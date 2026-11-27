import { planDaySchema, type PlanDayInput } from '#lib/shared/domain/schemas.ts';
import type { PlanWeek } from '#lib/shared/domain/types.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import { InvalidInputError } from '../../core/errors.ts';
import { requireTask } from '../../core/lookup.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const CAP_KEY = 'max_active_clients';
const DEFAULT_CAP = 3;

const toDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The Monday of the week that holds `day` (YYYY-MM-DD, UTC). */
export function weekStart(day: string): string {
	const ms = Date.parse(`${day}T00:00:00Z`);
	const weekday = (new Date(ms).getUTCDay() + 6) % 7;
	return toDay(ms - weekday * DAY_MS);
}

export class PlannerService {
	constructor(
		private readonly deps: ServiceDeps,
		private readonly clock: () => number = Date.now
	) {}

	plan(taskIdOrKey: string, input: PlanDayInput): { day: string | null } {
		const { day } = planDaySchema.parse(input);
		const task = requireTask(this.deps.repos, taskIdOrKey);
		this.deps.repos.planner.setPlan(task.id, day);
		return { day };
	}

	dayOf(taskIdOrKey: string): string | null {
		return this.deps.repos.planner.dayOf(requireTask(this.deps.repos, taskIdOrKey).id);
	}

	cap(): number {
		const stored = Number(this.deps.repos.planner.setting(CAP_KEY));
		return Number.isInteger(stored) && stored > 0 ? stored : DEFAULT_CAP;
	}

	setCap(cap: number): number {
		if (!Number.isInteger(cap) || cap < 1 || cap > 20)
			throw new InvalidInputError('The cap is a whole number from 1 to 20');
		this.deps.repos.planner.setSetting(CAP_KEY, String(cap));
		return cap;
	}

	/** Seven days from the Monday of the given day (default today): planned tasks and tracked time. */
	week(day?: string): PlanWeek {
		const { planner } = this.deps.repos;
		const start = weekStart(day ?? toDay(this.clock()));
		const days = Array.from({ length: 7 }, (_, i) =>
			toDay(Date.parse(`${start}T00:00:00Z`) + i * DAY_MS)
		);
		const planned = planner.planned(days[0], days[6]);
		const tracked = new Map(planner.trackedByDay(days[0], days[6]).map((r) => [r.day, r.minutes]));
		return {
			days: days.map((d) => ({
				day: d,
				planned: planned
					.filter((p) => p.day === d)
					.map((p) => ({
						key: p.key,
						title: p.title,
						epicKey: p.epic_key,
						projectKey: p.project_key,
						projectName: p.project_name,
						clientName: p.client_name
					})),
				trackedMinutes: tracked.get(d) ?? 0
			})),
			activeClients: { names: planner.activeClientNames(), cap: this.cap() }
		};
	}
}
