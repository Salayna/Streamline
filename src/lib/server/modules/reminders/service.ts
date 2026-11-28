import { createReminderSchema, type CreateReminderInput } from '#lib/shared/domain/schemas.ts';
import type { Reminder, ReminderRepeat } from '#lib/shared/domain/types.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import { InvalidInputError, NotFoundError } from '../../core/errors.ts';
import { newId, now } from '../../core/ids.ts';
import { localDay, localMinutes, minutesOf, nextDay } from '../notifications/local-time.ts';
import type { NotificationService } from '../notifications/service.ts';
import type { ReminderRecord } from './repository.ts';

const TICK_MS = 30_000;
const MAX_REMINDERS = 200;

const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
const isWeekend = (day: string) => weekday(day) === 0 || weekday(day) === 6;

/** The day a repeating reminder fires after `day`. */
export function following(day: string, repeat: ReminderRepeat, anchorDay: number): string {
	if (repeat === 'weekly') {
		let next = day;
		for (let i = 0; i < 7; i++) next = nextDay(next);
		return next;
	}
	if (repeat === 'monthly') {
		const [year, month] = day.split('-').map(Number);
		const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
		return new Date(Date.UTC(year, month, Math.min(anchorDay, last))).toISOString().slice(0, 10);
	}
	let next = nextDay(day);
	while (repeat === 'weekdays' && isWeekend(next)) next = nextDay(next);
	return next;
}

const view = ({ id, text, date, time, repeat, createdAt }: ReminderRecord): Reminder => ({
	id,
	text,
	date,
	time,
	repeat,
	createdAt
});

/**
 * Reminders the person asked for, once or repeating. Dates and times are wall-clock in the
 * notification time zone, so "every day at 09:00" stays at 09:00 across daylight saving changes.
 */
export class ReminderService {
	#timer: ReturnType<typeof setInterval> | undefined;
	#running = false;

	constructor(
		private readonly deps: ServiceDeps,
		private readonly notifications: NotificationService,
		private readonly clock: () => number = Date.now
	) {}

	#localNow() {
		const { timezone } = this.notifications.settings();
		return { day: localDay(this.clock(), timezone), minutes: localMinutes(this.clock(), timezone) };
	}

	#isDue(date: string, time: string, at: { day: string; minutes: number }) {
		return date < at.day || (date === at.day && minutesOf(time) <= at.minutes);
	}

	list(): Reminder[] {
		return this.deps.repos.reminders.list().map(view);
	}

	create(input: CreateReminderInput): Reminder {
		const { text, date, time, repeat } = createReminderSchema.parse(input);
		if (this.deps.repos.reminders.list().length >= MAX_REMINDERS)
			throw new InvalidInputError(
				`There are already ${MAX_REMINDERS} reminders. Delete some first.`
			);
		const anchorDay = Number(date.slice(8));
		const at = this.#localNow();
		let first = date;
		if (repeat === 'none') {
			if (this.#isDue(first, time, at))
				throw new InvalidInputError('That time has already passed.');
		} else {
			while (this.#isDue(first, time, at) || (repeat === 'weekdays' && isWeekend(first)))
				first = following(first, repeat, anchorDay);
		}
		const record = { id: newId(), text, date: first, time, repeat, anchorDay, createdAt: now() };
		this.deps.repos.reminders.insert(record);
		return view(record);
	}

	delete(id: string) {
		if (!this.deps.repos.reminders.delete(id)) throw new NotFoundError('Reminder', id);
	}

	/** Sends what is due. After a pause, each reminder is sent once, not once per missed day. */
	async tick(): Promise<void> {
		if (this.#running) return;
		this.#running = true;
		try {
			const { reminders } = this.deps.repos;
			const at = this.#localNow();
			for (const r of reminders.list()) {
				if (!this.#isDue(r.date, r.time, at)) continue;
				await this.notifications.notify({
					kind: 'reminder',
					title: 'Reminder',
					body: r.text,
					url: '/',
					dedupeKey: `reminder:${r.id}:${r.date}`
				});
				if (r.repeat === 'none') {
					reminders.delete(r.id);
					continue;
				}
				let next = following(r.date, r.repeat, r.anchorDay);
				while (this.#isDue(next, r.time, at)) next = following(next, r.repeat, r.anchorDay);
				reminders.reschedule(r.id, next);
			}
		} finally {
			this.#running = false;
		}
	}

	start() {
		this.stop();
		this.#timer = setInterval(() => void this.tick().catch(() => {}), TICK_MS);
		this.#timer.unref?.();
	}

	stop() {
		if (this.#timer) clearInterval(this.#timer);
		this.#timer = undefined;
	}
}
