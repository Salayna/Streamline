import { isHumanActor } from '#lib/shared/domain/actors.ts';
import {
	notificationSettingsSchema,
	registerDeviceSchema,
	type NotificationSettingsInput,
	type RegisterDeviceInput
} from '#lib/shared/domain/schemas.ts';
import type {
	AppNotification,
	NotificationKind,
	NotificationSettings,
	NotificationStatus
} from '#lib/shared/domain/types.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import type { DomainEvent } from '../../core/events.ts';
import { newId, now } from '../../core/ids.ts';
import type { TimeService } from '../time/service.ts';
import type { ApnsClient } from './apns.ts';
import { localDay, localMinutes, minutesOf } from './local-time.ts';

const SETTINGS_KEY = 'notification_settings';
const TICK_MS = 60_000;
/** Agent work is suggested for logging once the agent has been quiet this long. */
const QUIET_AFTER_MS = 15 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

const DEFAULTS: NotificationSettings = {
	needsYou: true,
	timeToLog: true,
	morningBrief: true,
	morningTime: '08:30',
	eveningWrap: true,
	eveningTime: '18:30',
	quietEnabled: true,
	quietStart: '22:00',
	quietEnd: '08:00',
	timezone: process.env.TZ || 'UTC'
};

export interface NotifyInput {
	kind: NotificationKind;
	title: string;
	body: string;
	url: string;
	dedupeKey?: string;
}

const truncate = (text: string, max: number) =>
	text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

/**
 * Notifications for the person: what needs them, and agent work they have not logged. Every
 * notification is stored (the in-app feed) and, when Apple push is configured and it is not quiet
 * hours, pushed to the registered phones.
 */
export class NotificationService {
	#timer: ReturnType<typeof setInterval> | undefined;
	/** Called with every stored notification; the assistant shows it in the conversation. */
	onCreated: ((notification: AppNotification) => void) | null = null;

	constructor(
		private readonly deps: ServiceDeps,
		private readonly apns: ApnsClient | null,
		private readonly time: TimeService,
		private readonly clock: () => number = Date.now
	) {}

	settings(): NotificationSettings {
		const stored = this.deps.repos.notifications.setting(SETTINGS_KEY);
		return {
			...DEFAULTS,
			...(stored ? (JSON.parse(stored) as Partial<NotificationSettings>) : {})
		};
	}

	setSettings(input: NotificationSettingsInput): NotificationSettings {
		const next = { ...this.settings(), ...notificationSettingsSchema.parse(input) };
		try {
			new Intl.DateTimeFormat('en-GB', { timeZone: next.timezone });
		} catch {
			throw new Error(`Unknown time zone '${next.timezone}'`);
		}
		this.deps.repos.notifications.setSetting(SETTINGS_KEY, JSON.stringify(next));
		return next;
	}

	status(): NotificationStatus {
		const { notifications } = this.deps.repos;
		return {
			pushConfigured: this.apns !== null,
			devices: notifications.devices().length,
			unread: notifications.unread()
		};
	}

	registerDevice(input: RegisterDeviceInput) {
		const { token, environment } = registerDeviceSchema.parse(input);
		this.deps.repos.notifications.upsertDevice(token.toLowerCase(), environment, now());
	}

	unregisterDevice(token: string) {
		this.deps.repos.notifications.deleteDevice(token.toLowerCase());
	}

	list(limit = 50): AppNotification[] {
		return this.deps.repos.notifications.list(Math.min(limit, 200));
	}

	markRead(ids?: string[]) {
		this.deps.repos.notifications.markRead(now(), ids);
	}

	#isQuiet(settings: NotificationSettings): boolean {
		if (!settings.quietEnabled) return false;
		const current = localMinutes(this.clock(), settings.timezone);
		const start = minutesOf(settings.quietStart);
		const end = minutesOf(settings.quietEnd);
		return start <= end ? current >= start && current < end : current >= start || current < end;
	}

	/** Stores the notification and pushes it; returns null when the same dedupe key was seen before. */
	async notify(input: NotifyInput): Promise<AppNotification | null> {
		const { notifications } = this.deps.repos;
		const settings = this.settings();
		// A reminder has a time the person chose, so quiet hours do not apply.
		const quiet = input.kind !== 'test' && input.kind !== 'reminder' && this.#isQuiet(settings);
		const record = {
			id: newId(),
			kind: input.kind,
			title: input.title,
			body: input.body,
			url: input.url,
			dedupeKey: input.dedupeKey ?? null,
			pushStatus: this.apns ? (quiet ? 'quiet' : 'pending') : 'not_configured',
			createdAt: now()
		};
		if (!notifications.insert(record)) return null;

		if (record.pushStatus === 'pending') {
			const status = await this.#push(record);
			notifications.setPushStatus(record.id, status);
			record.pushStatus = status;
		}
		const created: AppNotification = {
			id: record.id,
			kind: input.kind,
			title: input.title,
			body: input.body,
			url: input.url,
			createdAt: record.createdAt,
			readAt: null,
			pushStatus: record.pushStatus
		};
		try {
			this.onCreated?.(created);
		} catch {
			// The conversation is a convenience; it must not break a notification.
		}
		return created;
	}

	async #push(n: Omit<NotifyInput, 'dedupeKey'> & { id: string }): Promise<string> {
		const { notifications } = this.deps.repos;
		const devices = notifications.devices();
		if (!this.apns) return 'not_configured';
		if (devices.length === 0) return 'no_devices';
		const payload = {
			aps: {
				alert: { title: n.title, body: n.body },
				sound: 'default',
				badge: notifications.unread(),
				'thread-id': n.kind
			},
			url: n.url,
			kind: n.kind,
			id: n.id
		};
		let failure = '';
		let sent = 0;
		for (const device of devices) {
			try {
				const result = await this.apns.send(device.token, device.environment, payload);
				if (result.status === 200) sent++;
				else if (
					result.status === 410 ||
					['BadDeviceToken', 'Unregistered', 'DeviceTokenNotForTopic'].includes(result.reason)
				) {
					notifications.deleteDevice(device.token);
					failure = result.reason;
				} else failure = result.reason;
			} catch (error) {
				failure = error instanceof Error ? error.message : 'send failed';
			}
		}
		return sent > 0 ? 'sent' : `failed: ${failure}`;
	}

	async sendTest(): Promise<AppNotification> {
		const created = await this.notify({
			kind: 'test',
			title: 'Streamline',
			body: 'Notifications work.',
			url: '/'
		});
		return created!;
	}

	/** Events that need the person: an agent blocks a task on you, or asks or replies on a thread. */
	onEvent(event: DomainEvent): void {
		const profileName = this.deps.repos.profile.get()?.name;
		if (isHumanActor(event.actor, profileName)) return;
		const settings = this.settings();
		if (!settings.needsYou) return;

		if (event.type === 'task.blocked' && event.data.waitingOn === 'you') {
			void this.notify({
				kind: 'needs_you',
				title: `Needs you: ${event.data.key}`,
				body: truncate(event.data.reason ?? event.data.title, 160),
				url: `/task/${event.data.key}`,
				dedupeKey: `blocked:${event.taskId}:${now()}`
			});
		} else if (event.type === 'question.added') {
			void this.notify({
				kind: 'needs_you',
				title: `Question on ${event.data.key}`,
				body: truncate(event.data.question ?? event.data.title, 160),
				url: `/epic/${event.data.key}`,
				dedupeKey: `question:${event.data.questionIds?.join(',') ?? event.data.questionId ?? event.data.key}`
			});
		} else if (event.type === 'question.replied') {
			void this.notify({
				kind: 'needs_you',
				title: `Reply on ${event.data.key}`,
				body: truncate(event.data.body ?? event.data.title, 160),
				url: `/epic/${event.data.key}`,
				dedupeKey: `reply:${event.data.questionId}:${now()}`
			});
		}
	}

	/** At most one summary a day of the last day's agent work that nobody logged time for. */
	async tick(): Promise<void> {
		const settings = this.settings();
		// A notification stored in quiet hours is never pushed, and would use up the day's one.
		if (!settings.timeToLog || this.#isQuiet(settings)) return;
		const keys = [
			...new Set(
				this.time
					.suggestions()
					.filter((s) => {
						const age = this.clock() - Date.parse(s.at);
						return age >= QUIET_AFTER_MS && age < DAY_MS;
					})
					.map((s) => s.taskKey)
			)
		];
		if (keys.length === 0) return;
		await this.notify({
			kind: 'time_to_log',
			title: `${keys.length} ${keys.length === 1 ? 'task' : 'tasks'} may need time logged`,
			body: truncate(keys.join(', '), 160),
			url: '/',
			dedupeKey: `ttl:${localDay(this.clock(), settings.timezone)}`
		});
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
