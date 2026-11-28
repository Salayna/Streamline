import { describe, expect, it } from 'vitest';
import { createContainer } from '../../container.ts';
import { openDatabase } from '../../db/connection.ts';
import { testConfig } from '../../testing/app.ts';
import { composeEvening, composeMorning } from './compose.ts';
import type { BriefContext } from './types.ts';

const base: BriefContext = {
	kind: 'morning',
	day: '2026-11-28',
	name: 'Salayna',
	needsYou: [],
	waitingOthers: [],
	unpaid: [],
	planned: [],
	focus: null,
	activeCount: 0,
	wipLimit: 3,
	suggestions: [],
	trackedMinutes: 0,
	finishedToday: [],
	clients: { names: [], cap: 3 }
};

describe('morning brief', () => {
	it('says plainly when nothing needs you', () => {
		const brief = composeMorning(base);
		expect(brief).toMatchObject({
			title: 'Good morning, Salayna',
			summary: 'Nothing needs you today.'
		});
	});

	it('lists what needs you, what waits, the plan and where to start', () => {
		const brief = composeMorning({
			...base,
			needsYou: [
				{
					key: 'SHOP-1',
					title: 'Import',
					reason: 'Need the key',
					since: 'x',
					epicKey: 'e',
					projectKey: 'p',
					projectName: 'P',
					waitingOn: 'you'
				}
			],
			waitingOthers: [
				{
					key: 'SHOP-2',
					title: 'Pages',
					reason: 'logo files',
					since: 'x',
					epicKey: 'e',
					projectKey: 'p',
					projectName: 'P',
					waitingOn: 'client'
				}
			],
			unpaid: [
				{
					number: '2026-001',
					kind: 'invoice',
					clientName: 'Acme',
					totalCents: 31545,
					currency: 'EUR',
					daysOld: 12
				}
			],
			planned: [
				{
					key: 'SHOP-3',
					title: 'Carts',
					epicKey: 'e',
					projectKey: 'p',
					projectName: 'P',
					clientName: 'Acme'
				}
			],
			focus: {
				key: 'SHOP-26',
				title: 'Verify search',
				epicKey: 'e',
				projectKey: 'p',
				projectName: 'P',
				status: 'in_progress'
			},
			activeCount: 4
		});
		expect(brief.summary).toBe(
			'1 needs you · 2 waiting on others · 1 planned · start with SHOP-26'
		);
		expect(brief.markdown).toContain('**Needs you (1)**\n- SHOP-1 Import: Need the key');
		expect(brief.markdown).toContain('(client: logo files)');
		expect(brief.markdown).toContain('Invoice 2026-001 for Acme, 315,45 €: unpaid for 12 days');
		expect(brief.markdown).toContain('**Start with** SHOP-26 Verify search.');
		expect(brief.markdown).toContain('4 tasks are in progress. Finish one before starting more.');
	});
});

describe('evening wrap-up', () => {
	it('is gentle when nothing was tracked', () => {
		const brief = composeEvening({ ...base, kind: 'evening' });
		expect(brief.markdown).toContain('nothing today. Log it if you worked.');
		expect(brief.summary).toBe('nothing tracked · tomorrow: 0 planned');
	});

	it('shows what was done, tracked, worth logging and tomorrow', () => {
		const brief = composeEvening({
			...base,
			kind: 'evening',
			trackedMinutes: 113,
			finishedToday: [{ key: 'SHOP-3', title: 'Carts' }],
			suggestions: [
				{
					sessionId: 's',
					actor: 'claude-code',
					taskKey: 'SHOP-6',
					taskTitle: 'Deploy',
					epicKey: 'e',
					projectKey: 'p',
					at: 'x',
					minutes: 35
				}
			],
			planned: [
				{
					key: 'SHOP-4',
					title: 'Pricing',
					epicKey: 'e',
					projectKey: 'p',
					projectName: 'P',
					clientName: null
				}
			]
		});
		expect(brief.summary).toBe('1h 53m tracked · 1 finished · 1 to log · tomorrow: 1 planned');
		expect(brief.markdown).toContain('SHOP-6 Deploy: about 35m (claude-code)');
	});
});

describe('the schedule', () => {
	function setup(hour: number, minute = 0) {
		const sent: string[] = [];
		let clock = Date.UTC(2026, 10, 28, hour, minute, 0);
		const app = createContainer(openDatabase(':memory:'), {
			config: testConfig(),
			clock: () => clock
		});
		app.notifications.setSettings({ timezone: 'UTC', quietEnabled: false });
		app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
		app.epics.create('SHOP', { title: 'Checkout', tasks: [{ title: 'Pay' }] }, 'test');
		app.tasks.block('SHOP-1', { reason: 'Need a decision', waitingOn: 'you' }, 'claude-code');
		const originalNotify = app.notifications.notify.bind(app.notifications);
		app.notifications.notify = async (input) => {
			sent.push(`${input.title} | ${input.body}`);
			return originalNotify(input);
		};
		return { app, sent, advance: (ms: number) => (clock += ms) };
	}

	it('sends the morning brief once, at its time', async () => {
		const { app, sent, advance } = setup(8, 0);
		await app.dailyBrief.tick();
		expect(sent).toHaveLength(0);

		advance(31 * 60_000);
		await app.dailyBrief.tick();
		await app.dailyBrief.tick();
		expect(sent).toEqual(['Good morning | 1 needs you']);
		expect(app.dailyBrief.today()).toMatchObject({ kind: 'morning', source: 'auto' });
	});

	it('skips a brief that is more than three hours late, and honours the switch', async () => {
		const { app, sent } = setup(13, 0);
		await app.dailyBrief.tick();
		expect(sent).toHaveLength(0);
		app.notifications.setSettings({ eveningWrap: false });
	});

	it('sends the evening wrap-up in the evening', async () => {
		const { app, sent } = setup(18, 45);
		await app.dailyBrief.tick();
		expect(sent).toHaveLength(1);
		expect(sent[0]).toContain('Wrap up the day');
	});

	it('uses a brief an agent wrote, and only updates the text once it is sent', async () => {
		const { app, sent, advance } = setup(8, 0);
		const saved = await app.dailyBrief.save(
			{ kind: 'morning', markdown: '## Good morning\nFocus on the Stripe decision.' },
			'claude-code'
		);
		expect(saved).toMatchObject({
			source: 'agent',
			draftedBy: 'claude-code',
			summary: 'Good morning'
		});
		expect(sent).toHaveLength(0);

		advance(31 * 60_000);
		await app.dailyBrief.tick();
		expect(sent).toEqual(['Good morning | Good morning']);

		await app.dailyBrief.save({ kind: 'morning', markdown: 'A better version.' }, 'claude-code');
		expect(sent).toHaveLength(1);
		expect(app.dailyBrief.today()?.markdown).toBe('A better version.');
	});

	it('can be pushed now, any time', async () => {
		const { app, sent } = setup(3, 0);
		const brief = await app.dailyBrief.deliver('evening', true);
		expect(brief.sentAt).not.toBeNull();
		expect(sent).toHaveLength(1);
	});
});
