import type { TimeEntry } from '#lib/shared/domain/types.ts';
import { all, one, run, type Db } from '../../db/connection.ts';

interface EntryRow {
	id: string;
	task_id: string;
	started_at: string;
	ended_at: string | null;
	minutes: number | null;
	note: string;
	source: string;
}

const toEntry = (row: EntryRow): TimeEntry => ({
	id: row.id,
	taskId: row.task_id,
	startedAt: row.started_at,
	endedAt: row.ended_at,
	minutes: row.minutes,
	note: row.note,
	source: row.source === 'manual' ? 'manual' : 'timer'
});

export class TimeRepository {
	constructor(private readonly db: Db) {}

	insert(entry: TimeEntry) {
		run(
			this.db,
			`INSERT INTO time_entries (id, task_id, started_at, ended_at, minutes, note, source)
			 VALUES (:id, :taskId, :startedAt, :endedAt, :minutes, :note, :source)`,
			{ ...entry }
		);
	}

	finish(id: string, endedAt: string, minutes: number) {
		run(this.db, 'UPDATE time_entries SET ended_at = :endedAt, minutes = :minutes WHERE id = :id', {
			id,
			endedAt,
			minutes
		});
	}

	find(id: string): TimeEntry | undefined {
		const row = one<EntryRow>(this.db, 'SELECT * FROM time_entries WHERE id = :id', { id });
		return row && toEntry(row);
	}

	running(): TimeEntry | undefined {
		const row = one<EntryRow>(this.db, 'SELECT * FROM time_entries WHERE ended_at IS NULL');
		return row && toEntry(row);
	}

	listByTask(taskId: string): TimeEntry[] {
		return all<EntryRow>(
			this.db,
			'SELECT * FROM time_entries WHERE task_id = :taskId ORDER BY started_at DESC',
			{ taskId }
		).map(toEntry);
	}

	delete(id: string) {
		run(this.db, 'DELETE FROM time_entries WHERE id = :id', { id });
	}

	estimate(taskId: string): number | null {
		return (
			one<{ minutes: number }>(
				this.db,
				'SELECT minutes FROM task_estimates WHERE task_id = :taskId',
				{
					taskId
				}
			)?.minutes ?? null
		);
	}

	setEstimate(taskId: string, minutes: number | null) {
		if (minutes === null)
			run(this.db, 'DELETE FROM task_estimates WHERE task_id = :taskId', { taskId });
		else
			run(
				this.db,
				`INSERT INTO task_estimates (task_id, minutes) VALUES (:taskId, :minutes)
				 ON CONFLICT (task_id) DO UPDATE SET minutes = :minutes`,
				{ taskId, minutes }
			);
	}

	/** Estimated minutes per task of a project. */
	estimatesByTask(projectId: string): { task_id: string; minutes: number }[] {
		return all<{ task_id: string; minutes: number }>(
			this.db,
			`SELECT te.task_id, te.minutes FROM task_estimates te
			 JOIN tasks t ON t.id = te.task_id JOIN epics e ON e.id = t.epic_id WHERE e.project_id = :projectId`,
			{ projectId }
		);
	}

	/** Agent work per session and task that nobody handled yet, newest first. */
	suggestions(since: string): {
		session_id: string;
		actor: string;
		key: string;
		title: string;
		epic_key: string;
		project_key: string;
		first_at: string;
		last_at: string;
	}[] {
		return all(
			this.db,
			`SELECT a.session_id, a.actor, t.key, t.title, e.key AS epic_key, p.key AS project_key,
			 MIN(a.created_at) AS first_at, MAX(a.created_at) AS last_at
			 FROM activity a JOIN tasks t ON t.id = a.task_id JOIN epics e ON e.id = t.epic_id
			 JOIN projects p ON p.id = e.project_id
			 WHERE a.session_id IS NOT NULL AND a.task_id IS NOT NULL
			 AND a.actor <> 'ticket-sync'
			 AND NOT EXISTS (SELECT 1 FROM time_suggestions_handled h
			   WHERE h.session_id = a.session_id AND h.task_id = a.task_id)
			 GROUP BY a.session_id, a.task_id
			 HAVING MAX(a.created_at) >= :since
			 ORDER BY last_at DESC LIMIT 20`,
			{ since }
		);
	}

	markSuggestionHandled(sessionId: string, taskId: string, handledAt: string) {
		run(
			this.db,
			`INSERT OR IGNORE INTO time_suggestions_handled (session_id, task_id, handled_at)
			 VALUES (:sessionId, :taskId, :handledAt)`,
			{ sessionId, taskId, handledAt }
		);
	}

	/** Minutes of finished entries per task of a project. */
	minutesByTask(projectId: string): { task_id: string; minutes: number }[] {
		return all<{ task_id: string; minutes: number }>(
			this.db,
			`SELECT te.task_id, SUM(te.minutes) AS minutes
			 FROM time_entries te JOIN tasks t ON t.id = te.task_id JOIN epics e ON e.id = t.epic_id
			 WHERE e.project_id = :projectId AND te.minutes IS NOT NULL
			 GROUP BY te.task_id`,
			{ projectId }
		);
	}
}
