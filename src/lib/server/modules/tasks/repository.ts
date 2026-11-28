import type { Priority, WaitingOn, WorkStatus } from '#lib/shared/domain/constants.ts';
import type { ExternalRef, Task, WaitingItem, FocusItem } from '#lib/shared/domain/types.ts';
import { all, fromJson, one, run, toJson, type Db } from '../../db/connection.ts';

interface TaskRow {
	id: string;
	epic_id: string;
	key: string;
	title: string;
	description: string;
	summary: string;
	priority: string;
	assignee: string | null;
	dev_status: string;
	test_status: string;
	deploy_status: string;
	external_ref: string | null;
	position: number;
	comment_count: number;
	cancelled_at: string | null;
	blocked_at: string | null;
	blocked_by: string | null;
	block_reason: string | null;
	waiting_on: string | null;
	created_at: string;
	updated_at: string;
}

const toTask = (row: TaskRow): Task => ({
	id: row.id,
	epicId: row.epic_id,
	key: row.key,
	title: row.title,
	description: row.description,
	summary: row.summary,
	priority: row.priority as Priority,
	assignee: row.assignee,
	stages: {
		dev: row.dev_status as WorkStatus,
		test: row.test_status as WorkStatus,
		deploy: row.deploy_status as WorkStatus
	},
	externalRef: fromJson<ExternalRef | null>(row.external_ref, null),
	position: row.position,
	commentCount: row.comment_count,
	cancelledAt: row.cancelled_at,
	blockedAt: row.blocked_at,
	blockedBy: row.blocked_by,
	blockReason: row.block_reason,
	waitingOn: row.waiting_on as WaitingOn | null,
	createdAt: row.created_at,
	updatedAt: row.updated_at
});

const SELECT_TASK = `SELECT t.*, (SELECT COUNT(*) FROM task_comments c WHERE c.task_id = t.id) AS comment_count FROM tasks t`;

export class TaskRepository {
	constructor(private readonly db: Db) {}

	listByEpic(epicId: string): Task[] {
		return all<TaskRow>(this.db, `${SELECT_TASK} WHERE t.epic_id = :epicId ORDER BY t.position`, {
			epicId
		}).map(toTask);
	}

	listByProject(projectId: string): Task[] {
		return all<TaskRow>(
			this.db,
			`${SELECT_TASK} JOIN epics e ON e.id = t.epic_id WHERE e.project_id = :projectId`,
			{ projectId }
		).map(toTask);
	}

	/** Tasks whose last stage was finished on a day (by last update; UTC date). */
	finishedOn(day: string): { key: string; title: string }[] {
		return all<{ key: string; title: string }>(
			this.db,
			`SELECT key, title FROM tasks
			 WHERE cancelled_at IS NULL AND dev_status = 'done' AND test_status = 'done' AND deploy_status = 'done'
			 AND substr(updated_at, 1, 10) = :day ORDER BY updated_at`,
			{ day }
		);
	}

	/** Blocked tasks that are not cancelled, oldest first. */
	listWaiting(waitingOn?: WaitingOn): WaitingItem[] {
		return all<{
			key: string;
			title: string;
			epic_key: string;
			project_key: string;
			project_name: string;
			waiting_on: string | null;
			block_reason: string | null;
			blocked_at: string;
		}>(
			this.db,
			`SELECT t.key, t.title, e.key AS epic_key, p.key AS project_key, p.name AS project_name,
			 t.waiting_on, t.block_reason, t.blocked_at
			 FROM tasks t JOIN epics e ON e.id = t.epic_id JOIN projects p ON p.id = e.project_id
			 WHERE t.blocked_at IS NOT NULL AND t.cancelled_at IS NULL
			 ${waitingOn ? 'AND t.waiting_on = :waitingOn' : ''}
			 ORDER BY t.blocked_at`,
			waitingOn ? { waitingOn } : {}
		).map((row) => ({
			key: row.key,
			title: row.title,
			epicKey: row.epic_key,
			projectKey: row.project_key,
			projectName: row.project_name,
			waitingOn: row.waiting_on as WaitingOn | null,
			reason: row.block_reason,
			since: row.blocked_at
		}));
	}

	/** Open tasks of active projects that are not blocked, in the order to work on them. */
	listOpen(): (Omit<FocusItem, 'status'> & { stages: string[]; updatedAt: string })[] {
		return all<{
			key: string;
			title: string;
			dev_status: string;
			test_status: string;
			deploy_status: string;
			updated_at: string;
			epic_key: string;
			project_key: string;
			project_name: string;
		}>(
			this.db,
			`SELECT t.key, t.title, t.dev_status, t.test_status, t.deploy_status, t.updated_at,
			 e.key AS epic_key, p.key AS project_key, p.name AS project_name
			 FROM tasks t JOIN epics e ON e.id = t.epic_id JOIN projects p ON p.id = e.project_id
			 LEFT JOIN project_business pb ON pb.project_id = p.id
			 WHERE t.cancelled_at IS NULL AND t.blocked_at IS NULL AND e.archived_at IS NULL
			 AND NOT (t.dev_status = 'done' AND t.test_status = 'done' AND t.deploy_status = 'done')
			 AND COALESCE(pb.stage, 'active') = 'active'
			 ORDER BY p.position, e.position, t.position`
		).map((row) => ({
			key: row.key,
			title: row.title,
			epicKey: row.epic_key,
			projectKey: row.project_key,
			projectName: row.project_name,
			stages: [row.dev_status, row.test_status, row.deploy_status],
			updatedAt: row.updated_at
		}));
	}

	find(idOrKey: string): Task | undefined {
		const row = one<TaskRow>(this.db, `${SELECT_TASK} WHERE t.id = :v OR t.key = upper(:v)`, {
			v: idOrKey
		});
		return row && toTask(row);
	}

	findByExternalKey(keys: string[]): Task[] {
		if (keys.length === 0) return [];
		const marks = keys.map((_, i) => `:k${i}`).join(', ');
		const params = Object.fromEntries(keys.map((key, i) => [`k${i}`, key]));
		return all<TaskRow>(
			this.db,
			`${SELECT_TASK} WHERE json_extract(t.external_ref, '$.key') COLLATE NOCASE IN (${marks}) ORDER BY t.key`,
			params
		).map(toTask);
	}

	/** Key prefix matches rank before title matches. `text` must already have LIKE wildcards escaped. */
	searchByText(text: string, limit: number): Task[] {
		return all<TaskRow>(
			this.db,
			`${SELECT_TASK}
			 WHERE t.key LIKE :prefix ESCAPE '\\' OR t.title LIKE :contains ESCAPE '\\'
			 ORDER BY CASE WHEN t.key LIKE :prefix ESCAPE '\\' THEN 0 ELSE 1 END, t.updated_at DESC, t.key
			 LIMIT :limit`,
			{ prefix: `${text}%`, contains: `%${text}%`, limit }
		).map(toTask);
	}

	nextPosition(epicId: string): number {
		const row = one<{ next: number }>(
			this.db,
			'SELECT COALESCE(MAX(position) + 1, 0) AS next FROM tasks WHERE epic_id = :epicId',
			{
				epicId
			}
		);
		return row?.next ?? 0;
	}

	insert(task: Task) {
		run(
			this.db,
			`INSERT INTO tasks (id, epic_id, key, title, description, summary, priority, assignee, dev_status,
			 test_status, deploy_status, external_ref, position, cancelled_at, blocked_at, blocked_by, block_reason, waiting_on, created_at, updated_at)
			 VALUES (:id, :epicId, :key, :title, :description, :summary, :priority, :assignee, :dev, :test,
			 :deploy, :externalRef, :position, :cancelledAt, :blockedAt, 			 :blockedBy, :blockReason, :waitingOn, :createdAt, :updatedAt)`,
			{ ...this.#params(task), epicId: task.epicId, key: task.key, createdAt: task.createdAt }
		);
	}

	update(task: Task) {
		run(
			this.db,
			`UPDATE tasks SET epic_id = :epicId, title = :title, description = :description, summary = :summary,
			 priority = :priority, assignee = :assignee, dev_status = :dev, test_status = :test, deploy_status = :deploy,
			 external_ref = :externalRef, position = :position, cancelled_at = :cancelledAt, blocked_at = :blockedAt,
			 blocked_by = :blockedBy, block_reason = :blockReason, waiting_on = :waitingOn, updated_at = :updatedAt WHERE id = :id`,
			this.#params(task)
		);
	}

	setPosition(id: string, position: number) {
		run(this.db, 'UPDATE tasks SET position = :position WHERE id = :id', { id, position });
	}

	delete(id: string) {
		run(this.db, 'DELETE FROM tasks WHERE id = :id', { id });
	}

	#params(task: Task) {
		return {
			id: task.id,
			epicId: task.epicId,
			title: task.title,
			description: task.description,
			summary: task.summary,
			priority: task.priority,
			assignee: task.assignee,
			dev: task.stages.dev,
			test: task.stages.test,
			deploy: task.stages.deploy,
			externalRef: toJson(task.externalRef),
			position: task.position,
			cancelledAt: task.cancelledAt,
			blockedAt: task.blockedAt,
			blockedBy: task.blockedBy,
			blockReason: task.blockReason,
			waitingOn: task.waitingOn,
			updatedAt: task.updatedAt
		};
	}
}
