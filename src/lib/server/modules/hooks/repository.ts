import type { Hook } from '#lib/shared/domain/types.ts';
import { all, one, run, type Db } from '../../db/connection.ts';

export interface HookRecord extends Omit<Hook, 'signed'> {
	signingSecret: string | null;
}

interface Row {
	id: string;
	name: string;
	token: string;
	title_template: string;
	body_template: string;
	url_template: string;
	signing_secret: string | null;
	enabled: number;
	created_at: string;
	last_received_at: string | null;
	received_count: number;
}

const toRecord = (row: Row): HookRecord => ({
	id: row.id,
	name: row.name,
	token: row.token,
	titleTemplate: row.title_template,
	bodyTemplate: row.body_template,
	urlTemplate: row.url_template,
	signingSecret: row.signing_secret,
	enabled: row.enabled !== 0,
	createdAt: row.created_at,
	lastReceivedAt: row.last_received_at,
	receivedCount: row.received_count
});

export class HookRepository {
	constructor(private readonly db: Db) {}

	list(): HookRecord[] {
		return all<Row>(this.db, 'SELECT * FROM hooks ORDER BY created_at').map(toRecord);
	}

	find(id: string): HookRecord | undefined {
		const row = one<Row>(this.db, 'SELECT * FROM hooks WHERE id = :id', { id });
		return row && toRecord(row);
	}

	findByToken(token: string): HookRecord | undefined {
		const row = one<Row>(this.db, 'SELECT * FROM hooks WHERE token = :token', { token });
		return row && toRecord(row);
	}

	insert(hook: HookRecord) {
		run(
			this.db,
			`INSERT INTO hooks (id, name, token, title_template, body_template, url_template, signing_secret, enabled, created_at)
			 VALUES (:id, :name, :token, :titleTemplate, :bodyTemplate, :urlTemplate, :signingSecret, :enabled, :createdAt)`,
			{
				id: hook.id,
				name: hook.name,
				token: hook.token,
				titleTemplate: hook.titleTemplate,
				bodyTemplate: hook.bodyTemplate,
				urlTemplate: hook.urlTemplate,
				signingSecret: hook.signingSecret,
				enabled: hook.enabled ? 1 : 0,
				createdAt: hook.createdAt
			}
		);
	}

	update(hook: HookRecord) {
		run(
			this.db,
			`UPDATE hooks SET name = :name, token = :token, title_template = :titleTemplate, body_template = :bodyTemplate,
			 url_template = :urlTemplate, signing_secret = :signingSecret, enabled = :enabled WHERE id = :id`,
			{
				id: hook.id,
				name: hook.name,
				token: hook.token,
				titleTemplate: hook.titleTemplate,
				bodyTemplate: hook.bodyTemplate,
				urlTemplate: hook.urlTemplate,
				signingSecret: hook.signingSecret,
				enabled: hook.enabled ? 1 : 0
			}
		);
	}

	delete(id: string) {
		run(this.db, 'DELETE FROM hooks WHERE id = :id', { id });
	}

	received(id: string, at: string) {
		run(
			this.db,
			'UPDATE hooks SET last_received_at = :at, received_count = received_count + 1 WHERE id = :id',
			{ id, at }
		);
	}
}
