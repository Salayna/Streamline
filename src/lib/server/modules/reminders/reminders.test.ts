import { describe, expect, it } from 'vitest';
import { createContainer } from '../../container.ts';
import { openDatabase } from '../../db/connection.ts';
import { testConfig } from '../../testing/app.ts';
import { following } from './service.ts';

/** 27 November 2026 is a Friday. */
function setup() {
	let clock = Date.UTC(2026, 10, 27, 12, 0);
	const app = createContainer(openDatabase(':memory:'), {
		config: testConfig(),
		clock: () => clock
	});
	app.notifications.setSettings({ timezone: 'Europe/Paris' });
	return { app, advance: (hours: number) => (clock += hours * 3_600_000) };
}

const sent = (app: ReturnType<typeof setup>['app']) =>
	app.notifications.list().filter((n) => n.kind === 'reminder');

describe('reminders', () => {
	it('sends a one-off at its local time, once, then forgets it', async () => {
		const { app, advance } = setup();
		app.reminders.create({ text: 'Call Acme', date: '2026-11-27', time: '14:00' });
		await app.reminders.tick();
		expect(sent(app)).toHaveLength(0);
		advance(1);
		await app.reminders.tick();
		await app.reminders.tick();
		expect(sent(app).map((n) => n.body)).toEqual(['Call Acme']);
		expect(app.reminders.list()).toEqual([]);
		expect(app.assistant.thread().messages.at(-1)?.text).toBe('Reminder\nCall Acme');
	});

	it('moves a repeating one forward, sending once after a long pause', async () => {
		const { app, advance } = setup();
		app.reminders.create({ text: 'Stand up', date: '2026-11-27', time: '18:00', repeat: 'daily' });
		advance(24 * 5);
		await app.reminders.tick();
		expect(sent(app)).toHaveLength(1);
		expect(app.reminders.list()[0].date).toBe('2026-12-02');
	});

	it('starts a repeating one at its next occurrence and refuses a past one-off', () => {
		const { app } = setup();
		const input = { text: 'x', date: '2026-11-27', time: '09:00' };
		expect(() => app.reminders.create(input)).toThrow('already passed');
		expect(app.reminders.create({ ...input, repeat: 'weekdays' }).date).toBe('2026-11-30');
		expect(() => app.reminders.create({ ...input, date: '2026-02-30' })).toThrow();
		expect(() => app.reminders.create({ ...input, time: '25:00' })).toThrow();
	});

	it('keeps the day of a monthly reminder across a short month', () => {
		expect(following('2027-01-31', 'monthly', 31)).toBe('2027-02-28');
		expect(following('2027-02-28', 'monthly', 31)).toBe('2027-03-31');
	});

	it('records a chat exchange held on the phone', () => {
		const { app } = setup();
		app.assistant.record({ said: 'How are you?', reply: 'Quite well.' });
		expect(app.assistant.thread().messages.map((m) => [m.role, m.text])).toEqual([
			['user', 'How are you?'],
			['assistant', 'Quite well.']
		]);
		expect(app.assistant.pending()).toEqual([]);
	});
});
