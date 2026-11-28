import { saveBriefSchema, type SaveBriefInput } from '#lib/shared/domain/schemas.ts';
import type { BriefKind, DailyBrief } from '#lib/shared/domain/types.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import { newId, now } from '../../core/ids.ts';
import type { InvoiceService } from '../invoices/service.ts';
import { localDay, localMinutes, minutesOf, nextDay } from '../notifications/local-time.ts';
import type { NotificationService } from '../notifications/service.ts';
import type { PlannerService } from '../planner/service.ts';
import type { TaskService } from '../tasks/service.ts';
import type { TimeService } from '../time/service.ts';
import { compose } from './compose.ts';
import type { BriefContext } from './types.ts';

const TICK_MS = 60_000;
/** A brief missed because the server was down is still sent for this long after its time. */
const WINDOW_MINUTES = 180;
const WIP_LIMIT = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

const firstLine = (markdown: string) =>
	markdown
		.split('\n')
		.map((l) =>
			l
				.replace(/^[#>*\-\s]+/, '')
				.replace(/\*\*/g, '')
				.trim()
		)
		.find(Boolean) ?? '';

/**
 * The morning brief and the evening wrap-up: built from your own data on a schedule, or written by
 * an agent with save_brief, then pushed to your phone. No outside service is called.
 */
export class DailyBriefService {
	#timer: ReturnType<typeof setInterval> | undefined;
	/** Called when a brief is pushed; the assistant shows it in the conversation. */
	onDelivered: ((brief: DailyBrief) => void) | null = null;

	constructor(
		private readonly deps: ServiceDeps,
		private readonly notifications: NotificationService,
		private readonly tasks: TaskService,
		private readonly invoices: InvoiceService,
		private readonly planner: PlannerService,
		private readonly time: TimeService,
		private readonly clock: () => number = Date.now
	) {}

	#day(): string {
		return localDay(this.clock(), this.notifications.settings().timezone);
	}

	context(kind: BriefKind): BriefContext {
		const day = this.#day();
		const forDay = kind === 'morning' ? day : nextDay(day);
		const week = this.planner.week(forDay);
		const focus = this.tasks.focus();
		const waiting = this.tasks.waiting();
		return {
			kind,
			day,
			name: this.deps.repos.profile.get()?.name ?? null,
			needsYou: waiting.filter((w) => w.waitingOn === 'you'),
			waitingOthers: waiting.filter((w) => w.waitingOn !== 'you'),
			unpaid: this.invoices.awaiting().map((i) => ({
				number: i.number,
				kind: i.kind,
				clientName: i.clientName,
				totalCents: i.totalCents,
				currency: i.currency,
				daysOld: Math.max(0, Math.floor((this.clock() - Date.parse(i.issueDate)) / DAY_MS))
			})),
			planned: week.days.find((d) => d.day === forDay)?.planned ?? [],
			focus: focus.candidates[0] ?? null,
			activeCount: focus.activeCount,
			wipLimit: WIP_LIMIT,
			suggestions: this.time.suggestions(),
			// shortcut: tracked time and finished tasks use UTC dates, so they can be off by a few hours around midnight.
			trackedMinutes: this.planner.week(day).days.find((d) => d.day === day)?.trackedMinutes ?? 0,
			finishedToday: this.tasks.finishedOn(day),
			clients: week.activeClients
		};
	}

	/** A brief built now, without storing or sending it. */
	preview(kind: BriefKind) {
		return compose(kind, this.context(kind));
	}

	/** The newest brief of today, for the home screen. */
	today(): DailyBrief | null {
		return this.deps.repos.dailyBriefs.latestOfDay(this.#day()) ?? null;
	}

	/** An agent writes the brief; it replaces the built one, and is pushed at the usual time if not sent yet. */
	async save(input: SaveBriefInput, actor: string): Promise<DailyBrief> {
		const { kind, markdown, summary } = saveBriefSchema.parse(input);
		const day = this.#day();
		const built = compose(kind, this.context(kind));
		this.deps.repos.dailyBriefs.upsert({
			id: newId(),
			day,
			kind,
			title: built.title,
			summary: (summary ?? firstLine(markdown)).slice(0, 200),
			markdown,
			source: 'agent',
			draftedBy: actor,
			createdAt: now()
		});
		await this.#sendIfDue(kind);
		return this.deps.repos.dailyBriefs.find(day, kind)!;
	}

	/** Builds (unless an agent wrote it) and pushes a brief. `manual` ignores the schedule and the sent flag. */
	async deliver(kind: BriefKind, manual = false): Promise<DailyBrief> {
		const { dailyBriefs } = this.deps.repos;
		const day = this.#day();
		let brief = dailyBriefs.find(day, kind);
		if (!brief || (brief.source === 'auto' && (manual || !brief.sentAt))) {
			const built = compose(kind, this.context(kind));
			dailyBriefs.upsert({
				id: brief?.id ?? newId(),
				day,
				kind,
				...built,
				source: 'auto',
				draftedBy: null,
				createdAt: now()
			});
			brief = dailyBriefs.find(day, kind)!;
		}
		if (manual || !brief.sentAt) {
			await this.notifications.notify({
				kind: 'brief',
				title: brief.title,
				body: brief.summary,
				url: '/',
				dedupeKey: `brief:${day}:${kind}${manual ? `:${this.clock()}` : ''}`
			});
			dailyBriefs.markSent(day, kind, now());
			try {
				this.onDelivered?.(dailyBriefs.find(day, kind)!);
			} catch {
				// The conversation is a convenience; it must not break the brief.
			}
		}
		return dailyBriefs.find(day, kind)!;
	}

	async #sendIfDue(kind: BriefKind) {
		const settings = this.notifications.settings();
		const at = kind === 'morning' ? settings.morningTime : settings.eveningTime;
		const enabled = kind === 'morning' ? settings.morningBrief : settings.eveningWrap;
		const nowMin = localMinutes(this.clock(), settings.timezone);
		const start = minutesOf(at);
		if (!enabled || nowMin < start || nowMin >= start + WINDOW_MINUTES) return;
		if (this.deps.repos.dailyBriefs.find(this.#day(), kind)?.sentAt) return;
		await this.deliver(kind);
	}

	async tick() {
		for (const kind of ['morning', 'evening'] as const) await this.#sendIfDue(kind);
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
