import { all, one, run, type Db } from '../../db/connection.ts';

export interface PlannedRow {
	day: string;
	key: string;
	title: string;
	epic_key: string;
	project_key: string;
	project_name: string;
	client_name: string | null;
}

export class PlannerRepository {
	constructor(private readonly db: Db) {}

	setPlan(taskId: string, day: string | null) {
		if (day === null) run(this.db, 'DELETE FROM plan_items WHERE task_id = :taskId', { taskId });
		else
			run(
				this.db,
				`INSERT INTO plan_items (task_id, day) VALUES (:taskId, :day)
				 ON CONFLICT (task_id) DO UPDATE SET day = :day`,
				{ taskId, day }
			);
	}

	dayOf(taskId: string): string | null {
		return (
			one<{ day: string }>(this.db, 'SELECT day FROM plan_items WHERE task_id = :taskId', {
				taskId
			})?.day ?? null
		);
	}

	planned(from: string, to: string): PlannedRow[] {
		return all<PlannedRow>(
			this.db,
			`SELECT pi.day, t.key, t.title, e.key AS epic_key, p.key AS project_key, p.name AS project_name,
			 c.name AS client_name
			 FROM plan_items pi JOIN tasks t ON t.id = pi.task_id JOIN epics e ON e.id = t.epic_id
			 JOIN projects p ON p.id = e.project_id
			 LEFT JOIN project_business pb ON pb.project_id = p.id
			 LEFT JOIN clients c ON c.id = pb.client_id
			 WHERE pi.day BETWEEN :from AND :to AND t.cancelled_at IS NULL
			 ORDER BY pi.day, p.position, t.key`,
			{ from, to }
		);
	}

	trackedByDay(from: string, to: string): { day: string; minutes: number }[] {
		return all<{ day: string; minutes: number }>(
			this.db,
			`SELECT substr(started_at, 1, 10) AS day, SUM(minutes) AS minutes FROM time_entries
			 WHERE minutes IS NOT NULL AND substr(started_at, 1, 10) BETWEEN :from AND :to GROUP BY day`,
			{ from, to }
		);
	}

	/** Names of the clients that have a project in the active stage. */
	activeClientNames(): string[] {
		return all<{ name: string }>(
			this.db,
			`SELECT DISTINCT c.name AS name FROM project_business pb JOIN clients c ON c.id = pb.client_id
			 WHERE pb.stage = 'active' ORDER BY c.name COLLATE NOCASE`
		).map((row) => row.name);
	}

	setting(key: string): string | null {
		return (
			one<{ value: string }>(this.db, 'SELECT value FROM app_settings WHERE key = :key', { key })
				?.value ?? null
		);
	}

	setSetting(key: string, value: string) {
		run(
			this.db,
			`INSERT INTO app_settings (key, value) VALUES (:key, :value)
			 ON CONFLICT (key) DO UPDATE SET value = :value`,
			{ key, value }
		);
	}
}
