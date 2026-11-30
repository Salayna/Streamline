import { exactDays } from '#lib/shared/domain/days.ts';
import { logTimeSchema, type LogTimeInput } from '#lib/shared/domain/schemas.ts';
import { computeProgress } from '#lib/shared/domain/progress.ts';
import type {
	ProjectTime,
	RunningTimer,
	TimeEntry,
	TimeSuggestion
} from '#lib/shared/domain/types.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import { NotFoundError } from '../../core/errors.ts';
import { newId, now } from '../../core/ids.ts';
import { requireEpic, requireProject, requireTask } from '../../core/lookup.ts';

const MINUTE_MS = 60_000;

export class TimeService {
	constructor(private readonly deps: ServiceDeps) {}

	#minutesBetween(startedAt: string, endedAt: string) {
		return Math.max(1, Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / MINUTE_MS));
	}

	/** Only one timer runs: starting another stops the running one first. */
	start(taskIdOrKey: string): TimeEntry {
		const task = requireTask(this.deps.repos, taskIdOrKey);
		this.stop();
		const entry: TimeEntry = {
			id: newId(),
			taskId: task.id,
			startedAt: now(),
			endedAt: null,
			minutes: null,
			note: '',
			source: 'timer'
		};
		this.deps.repos.time.insert(entry);
		return entry;
	}

	/** Returns the finished entry, or null when nothing was running. */
	stop(): TimeEntry | null {
		const running = this.deps.repos.time.running();
		if (!running) return null;
		const endedAt = now();
		const minutes = this.#minutesBetween(running.startedAt, endedAt);
		this.deps.repos.time.finish(running.id, endedAt, minutes);
		return { ...running, endedAt, minutes };
	}

	running(): RunningTimer | null {
		const entry = this.deps.repos.time.running();
		if (!entry) return null;
		const { repos } = this.deps;
		const task = requireTask(repos, entry.taskId);
		const epic = requireEpic(repos, task.epicId);
		const project = requireProject(repos, epic.projectId);
		return {
			entryId: entry.id,
			startedAt: entry.startedAt,
			taskKey: task.key,
			taskTitle: task.title,
			epicKey: epic.key,
			projectKey: project.key
		};
	}

	log(taskIdOrKey: string, input: LogTimeInput): TimeEntry {
		const { minutes, note } = logTimeSchema.parse(input);
		const task = requireTask(this.deps.repos, taskIdOrKey);
		const endedAt = now();
		const entry: TimeEntry = {
			id: newId(),
			taskId: task.id,
			startedAt: new Date(Date.parse(endedAt) - minutes * MINUTE_MS).toISOString(),
			endedAt,
			minutes,
			note,
			source: 'manual'
		};
		this.deps.repos.time.insert(entry);
		return entry;
	}

	list(taskIdOrKey: string): TimeEntry[] {
		return this.deps.repos.time.listByTask(requireTask(this.deps.repos, taskIdOrKey).id);
	}

	/** Agent sessions that touched a task in the last two weeks and have no time logged for it yet. */
	suggestions(): TimeSuggestion[] {
		const since = new Date(Date.now() - 14 * 24 * MINUTE_MS * 60).toISOString();
		return this.deps.repos.time.suggestions(since).map((row) => ({
			sessionId: row.session_id,
			actor: row.actor,
			taskKey: row.key,
			taskTitle: row.title,
			epicKey: row.epic_key,
			projectKey: row.project_key,
			// shortcut: the span between the first and last change stands for the work; it is clamped to 5 min to 4 h.
			minutes: Math.min(240, Math.max(5, this.#minutesBetween(row.first_at, row.last_at))),
			at: row.last_at
		}));
	}

	logSuggestion(sessionId: string, taskIdOrKey: string, minutes?: number): TimeEntry {
		const task = requireTask(this.deps.repos, taskIdOrKey);
		const suggestion = this.suggestions().find(
			(s) => s.sessionId === sessionId && s.taskKey === task.key
		);
		if (!suggestion) throw new NotFoundError('Time suggestion', `${sessionId}/${task.key}`);
		const entry = this.log(task.id, {
			minutes: minutes ?? suggestion.minutes,
			note: `Agent ${suggestion.actor}`
		});
		this.deps.repos.time.markSuggestionHandled(sessionId, task.id, now());
		return entry;
	}

	dismissSuggestion(sessionId: string, taskIdOrKey: string) {
		const task = requireTask(this.deps.repos, taskIdOrKey);
		this.deps.repos.time.markSuggestionHandled(sessionId, task.id, now());
	}

	estimate(taskIdOrKey: string): number | null {
		return this.deps.repos.time.estimate(requireTask(this.deps.repos, taskIdOrKey).id);
	}

	setEstimate(taskIdOrKey: string, minutes: number | null): number | null {
		const task = requireTask(this.deps.repos, taskIdOrKey);
		this.deps.repos.time.setEstimate(task.id, minutes);
		return minutes;
	}

	delete(entryId: string) {
		if (!this.deps.repos.time.find(entryId)) throw new NotFoundError('Time entry', entryId);
		this.deps.repos.time.delete(entryId);
	}

	/** What the tracked time of a project is worth next to its budget and its progress. */
	forProject(projectIdOrKey: string): ProjectTime {
		const { repos } = this.deps;
		const project = requireProject(repos, projectIdOrKey);
		const business = repos.business.findBusiness(project.id);
		const client = business?.clientId ? repos.business.findClient(business.clientId) : undefined;
		const tasks = repos.tasks.listByProject(project.id);
		const titles = new Map(tasks.map((t) => [t.id, t]));
		const byTask = repos.time
			.minutesByTask(project.id)
			.map((row) => ({
				key: titles.get(row.task_id)!.key,
				title: titles.get(row.task_id)!.title,
				minutes: row.minutes
			}))
			.sort((a, b) => b.minutes - a.minutes);
		const minutes = byTask.reduce((sum, t) => sum + t.minutes, 0);
		const trackedByTask = new Map(byTask.map((t) => [t.key, t.minutes]));
		const estimates = repos.time.estimatesByTask(project.id);
		const estimateMinutes = estimates.reduce((sum, e) => sum + e.minutes, 0);
		const trackedOnEstimatedMinutes = estimates.reduce(
			(sum, e) => sum + (trackedByTask.get(titles.get(e.task_id)!.key) ?? 0),
			0
		);
		const rateCents = client?.rateCents ?? null;
		const valueCents = rateCents === null ? null : Math.round(exactDays(minutes) * rateCents);
		const budgetCents = business?.budgetCents ?? null;
		return {
			minutes,
			rateCents,
			currency: client?.currency ?? 'EUR',
			valueCents,
			budgetCents,
			budgetUsedPercent:
				valueCents === null || !budgetCents ? null : Math.round((valueCents / budgetCents) * 100),
			progressPercent: computeProgress(tasks.filter((t) => !t.cancelledAt)).percent,
			estimateMinutes,
			trackedOnEstimatedMinutes,
			byTask
		};
	}
}
