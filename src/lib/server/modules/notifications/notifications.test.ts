import { generateKeyPairSync, verify } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createContainer } from '../../container.ts';
import { openDatabase } from '../../db/connection.ts';
import { testConfig } from '../../testing/app.ts';
import type { ApnsTransport } from './apns.ts';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const TOKEN = 'ab'.repeat(32);

interface Sent {
	host: string;
	path: string;
	headers: Record<string, string>;
	body: { aps: { alert: { title: string; body: string }; badge: number }; url: string };
}

function setup({ hour = 12, status = 200, reason = '' } = {}) {
	const sent: Sent[] = [];
	const transport: ApnsTransport = async (host, path, headers, body) => {
		sent.push({ host, path, headers, body: JSON.parse(body) });
		return { status, body: reason ? JSON.stringify({ reason }) : '' };
	};
	let clock = Date.UTC(2026, 10, 27, hour, 0, 0);
	const app = createContainer(openDatabase(':memory:'), {
		config: {
			...testConfig(),
			apns: { key: PEM, keyPath: null, keyId: 'KEY123', teamId: 'TEAM123', topic: 'app.test' }
		},
		apnsTransport: transport,
		clock: () => clock
	});
	app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
	app.epics.create('SHOP', { title: 'Checkout', tasks: [{ title: 'Pay' }] }, 'test');
	app.notifications.setSettings({ timezone: 'UTC' });
	app.notifications.registerDevice({ token: TOKEN, environment: 'sandbox' });
	return { app, sent, advance: (ms: number) => (clock += ms) };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('push', () => {
	it('signs a valid ES256 token and sends to the sandbox host for a sandbox device', async () => {
		const { app, sent } = setup();
		const created = await app.notifications.sendTest();
		expect(created.pushStatus).toBe('sent');
		expect(sent).toHaveLength(1);
		expect(sent[0]).toMatchObject({
			host: 'api.sandbox.push.apple.com',
			path: `/3/device/${TOKEN}`
		});
		expect(sent[0].headers).toMatchObject({ 'apns-topic': 'app.test', 'apns-push-type': 'alert' });

		const [header, claims, signature] = sent[0].headers.authorization
			.replace('bearer ', '')
			.split('.');
		expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({
			alg: 'ES256',
			kid: 'KEY123'
		});
		expect(JSON.parse(Buffer.from(claims, 'base64url').toString()).iss).toBe('TEAM123');
		expect(
			verify(
				'sha256',
				Buffer.from(`${header}.${claims}`),
				{ key: publicKey, dsaEncoding: 'ieee-p1363' },
				Buffer.from(signature, 'base64url')
			)
		).toBe(true);
	});

	it('drops a device Apple no longer knows', async () => {
		const { app } = setup({ status: 410, reason: 'Unregistered' });
		const created = await app.notifications.sendTest();
		expect(created.pushStatus).toContain('failed');
		expect(app.notifications.status().devices).toBe(0);
	});
});

describe('needs you', () => {
	it('notifies when an agent blocks a task on you, and not for people or other waits', async () => {
		const { app, sent } = setup();
		app.tasks.block(
			'SHOP-1',
			{ reason: 'Need the Stripe key', waitingOn: 'client' },
			'claude-code'
		);
		app.tasks.unblock('SHOP-1', 'dashboard');
		app.tasks.block('SHOP-1', { waitingOn: 'you' }, 'dashboard');
		app.tasks.unblock('SHOP-1', 'dashboard');
		await settle();
		expect(sent).toHaveLength(0);

		app.tasks.block('SHOP-1', { reason: 'Need the Stripe key', waitingOn: 'you' }, 'claude-code');
		await settle();
		expect(sent).toHaveLength(1);
		expect(sent[0].body.url).toBe('/task/SHOP-1');
		expect(sent[0].body.aps.alert).toEqual({
			title: 'Needs you: SHOP-1',
			body: 'Need the Stripe key'
		});
		expect(sent[0].body.aps.badge).toBe(1);
	});

	it('notifies for a question an agent asks, and honours the switch', async () => {
		const { app, sent } = setup();
		app.questions.add(
			'SHOP-E1',
			{ questions: [{ question: 'Which payment provider?' }] },
			'claude-code'
		);
		await settle();
		expect(app.notifications.list().map((n) => n.title)).toContain('Question on SHOP-E1');

		const before = sent.length;
		app.notifications.setSettings({ needsYou: false });
		app.tasks.block('SHOP-1', { waitingOn: 'you' }, 'claude-code');
		await settle();
		expect(sent).toHaveLength(before);
	});

	it('keeps the notification but holds the push during quiet hours', async () => {
		const { app, sent } = setup({ hour: 23 });
		app.tasks.block('SHOP-1', { reason: 'Need a decision', waitingOn: 'you' }, 'claude-code');
		await settle();
		expect(sent).toHaveLength(0);
		expect(app.notifications.list()[0]).toMatchObject({
			title: 'Needs you: SHOP-1',
			pushStatus: 'quiet'
		});
	});
});

describe('time to log', () => {
	function agentWork(
		app: ReturnType<typeof setup>['app'],
		atMinutesAgo: [number, number],
		now: number,
		{ session = 's1', actor = 'claude-code' } = {}
	) {
		const task = app.tasks.get('SHOP-1');
		const epic = app.epics.get(task.epicId);
		const insert = app.db.prepare(
			`INSERT INTO activity (id, seq, project_id, epic_id, task_id, actor, action, message, data, created_at, session_id)
			 VALUES (:id, (SELECT COALESCE(MAX(seq), 0) + 1 FROM activity), :projectId, :epicId, :taskId, :actor, 'task.stage_changed', 'x', '{}', :at, :session)`
		);
		for (const [i, minutes] of atMinutesAgo.entries())
			insert.run({
				id: `${session}-${i}`,
				actor,
				session,
				projectId: epic.projectId,
				epicId: epic.id,
				taskId: task.id,
				at: new Date(now - minutes * 60_000).toISOString()
			});
	}

	it('waits until the agent has been quiet, then asks once', async () => {
		const { app, sent, advance } = setup();
		agentWork(app, [50, 5], Date.UTC(2026, 10, 27, 12, 0, 0));
		await app.notifications.tick();
		expect(sent).toHaveLength(0);

		advance(20 * 60_000);
		await app.notifications.tick();
		await app.notifications.tick();
		expect(sent).toHaveLength(1);
		expect(sent[0].body.aps.alert.title).toBe('1 task may need time logged');
		expect(sent[0].body.url).toBe('/');
	});

	it('sends one summary a day, however many sessions there are', async () => {
		const { app, sent, advance } = setup();
		const noon = Date.UTC(2026, 10, 27, 12, 0, 0);
		agentWork(app, [50, 20], noon);
		await app.notifications.tick();
		agentWork(app, [40, 20], noon, { session: 's2' });
		advance(60 * 60_000);
		await app.notifications.tick();
		expect(sent).toHaveLength(1);

		advance(24 * 60 * 60_000);
		agentWork(app, [40, 20], noon + 25 * 60 * 60_000, { session: 's3' });
		await app.notifications.tick();
		expect(sent).toHaveLength(2);
	});

	it('ignores ticket sync and work older than a day', async () => {
		const { app, sent } = setup();
		const noon = Date.UTC(2026, 10, 27, 12, 0, 0);
		agentWork(app, [50, 20], noon, { actor: 'ticket-sync' });
		expect(app.time.suggestions()).toEqual([]);
		agentWork(app, [26 * 60, 25 * 60], noon, { session: 's2' });
		await app.notifications.tick();
		expect(sent).toHaveLength(0);
	});

	it('waits for quiet hours to end before using the daily summary', async () => {
		const { app, sent, advance } = setup({ hour: 23 });
		agentWork(app, [50, 20], Date.UTC(2026, 10, 27, 23, 0, 0));
		await app.notifications.tick();
		expect(app.notifications.list()).toEqual([]);

		advance(10 * 60 * 60_000);
		await app.notifications.tick();
		expect(sent).toHaveLength(1);
	});

	it('stays quiet when the trigger is off or the time was logged', async () => {
		const { app, sent, advance } = setup();
		agentWork(app, [50, 20], Date.UTC(2026, 10, 27, 12, 0, 0));
		advance(30 * 60_000);
		app.notifications.setSettings({ timeToLog: false });
		await app.notifications.tick();
		expect(sent).toHaveLength(0);

		app.notifications.setSettings({ timeToLog: true });
		app.time.logSuggestion('s1', 'SHOP-1');
		await app.notifications.tick();
		expect(sent).toHaveLength(0);
	});
});

describe('feed', () => {
	it('counts unread and marks them read', async () => {
		const { app } = setup();
		await app.notifications.sendTest();
		expect(app.notifications.status().unread).toBe(1);
		app.notifications.markRead();
		expect(app.notifications.status().unread).toBe(0);
	});
});
