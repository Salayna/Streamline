import { describe, expect, it } from 'vitest';
import { testApp } from '../../testing/app.ts';
import { parseIntent } from './intents.ts';

describe('intents', () => {
	it.each([
		['What should I do now?', { type: 'now' }],
		['quoi faire maintenant', { type: 'now' }],
		['next', { type: 'next' }],
		['Not this one', { type: 'next' }],
		["What's waiting on me?", { type: 'needs' }],
		['en attente chez le client', { type: 'waiting' }],
		['any unpaid invoices?', { type: 'unpaid' }],
		["Today's brief", { type: 'brief', kind: 'morning' }],
		['wrap up the day', { type: 'brief', kind: 'evening' }],
		['This week', { type: 'week' }],
		['start shop-3', { type: 'start', key: 'SHOP-3' }],
		['démarre', { type: 'start', key: null }],
		['stop', { type: 'stop' }],
		['log 30 min on SHOP-3', { type: 'log', key: 'SHOP-3', minutes: 30 }],
		['log 1.5h SHOP-12', { type: 'log', key: 'SHOP-12', minutes: 90 }],
		['accept SHOP-6', { type: 'accept', key: 'SHOP-6' }],
		['what should I log?', { type: 'logthis' }],
		['hello', { type: 'greet' }],
		['write me a poem about invoices and tigers', { type: 'unknown' }]
	])('%s', (text, expected) => {
		expect(parseIntent(text)).toMatchObject(expected);
	});
});

describe('assistant', () => {
	function setup() {
		const { app } = testApp();
		app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
		app.epics.create(
			'SHOP',
			{ title: 'Checkout', tasks: [{ title: 'Cart' }, { title: 'Pay' }] },
			'test'
		);
		return app;
	}

	it('suggests a task with action chips, and moves on when asked', () => {
		const app = setup();
		const [, first] = app.assistant.say({ text: 'What should I do now?' });
		expect(first.text).toContain('Start with SHOP-1: Cart');
		expect(first.actions.map((a) => a.say)).toEqual(['start SHOP-1', 'next']);
		expect(first.links).toEqual([{ label: 'Open', path: '/task/SHOP-1' }]);

		const [, second] = app.assistant.say({ text: 'next' });
		expect(second.text).toContain('SHOP-2: Pay');
	});

	it('does things: starts and stops the timer, logs time', () => {
		const app = setup();
		expect(app.assistant.say({ text: 'start SHOP-2' })[1].text).toContain(
			'Timer started on SHOP-2'
		);
		expect(app.time.running()?.taskKey).toBe('SHOP-2');
		expect(app.assistant.say({ text: 'stop' })[1].text).toMatch(/^Stopped\./);
		expect(app.assistant.say({ text: 'stop' })[1].text).toBe('No timer is running.');
		expect(app.assistant.say({ text: 'log 45 min on SHOP-1' })[1].text).toContain(
			'Logged 45m on SHOP-1'
		);
		expect(app.time.forProject('SHOP').minutes).toBeGreaterThanOrEqual(45);
	});

	it('lists what needs you and tells the truth when nothing does', () => {
		const app = setup();
		expect(app.assistant.say({ text: "what's waiting on me" })[1].text).toBe(
			'Nothing is waiting on you.'
		);
		app.tasks.block('SHOP-1', { reason: 'Need the key', waitingOn: 'you' }, 'claude-code');
		const reply = app.assistant.say({ text: "what's waiting on me" })[1];
		expect(reply.text).toContain('SHOP-1 Cart: Need the key');
		expect(reply.links[0]).toEqual({ label: 'SHOP-1', path: '/task/SHOP-1' });
	});

	it('answers an unknown request later through an agent', () => {
		const app = setup();
		const [user, pending] = app.assistant.say({ text: 'draft a reminder for Acme' });
		expect(pending.kind).toBe('pending');
		expect(app.assistant.pending()).toMatchObject([
			{ id: user.id, text: 'draft a reminder for Acme' }
		]);

		const answer = app.assistant.reply({
			to: user.id,
			text: 'Drafted: "Hi Acme, a gentle reminder…"'
		});
		expect(answer.kind).toBe('text');
		expect(app.assistant.pending()).toEqual([]);
		expect(() => app.assistant.reply({ to: 'nope', text: 'x' })).toThrow(/not found/);
	});

	it('puts what Briefline noticed and its briefs into the thread, speaking first', async () => {
		const app = setup();
		app.tasks.block('SHOP-1', { reason: 'Need a decision', waitingOn: 'you' }, 'claude-code');
		await new Promise((resolve) => setTimeout(resolve, 20));
		await app.dailyBrief.deliver('morning', true);

		const kinds = app.assistant.thread().messages.map((m) => [m.role, m.kind]);
		expect(kinds).toEqual([
			['assistant', 'notice'],
			['assistant', 'brief']
		]);
		expect(app.assistant.thread().messages[0]).toMatchObject({
			text: 'Needs you: SHOP-1\nNeed a decision',
			links: [{ label: 'Open', path: '/task/SHOP-1' }]
		});
	});
});
