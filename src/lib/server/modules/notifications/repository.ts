import type { AppNotification, NotificationKind } from '#lib/shared/domain/types.ts';
import { all, one, run, type Db } from '../../db/connection.ts';

export interface DeviceRecord {
	token: string;
	environment: 'sandbox' | 'production';
}

interface NotificationRow {
	id: string;
	kind: string;
	title: string;
	body: string;
	url: string;
	push_status: string;
	created_at: string;
	read_at: string | null;
}

const toNotification = (row: NotificationRow): AppNotification => ({
	id: row.id,
	kind: row.kind as NotificationKind,
	title: row.title,
	body: row.body,
	url: row.url,
	createdAt: row.created_at,
	readAt: row.read_at,
	pushStatus: row.push_status
});

export class NotificationRepository {
	constructor(private readonly db: Db) {}

	upsertDevice(token: string, environment: string, at: string) {
		run(
			this.db,
			`INSERT INTO push_devices (token, environment, created_at, last_seen_at)
			 VALUES (:token, :environment, :at, :at)
			 ON CONFLICT (token) DO UPDATE SET environment = :environment, last_seen_at = :at`,
			{ token, environment, at }
		);
	}

	deleteDevice(token: string) {
		run(this.db, 'DELETE FROM push_devices WHERE token = :token', { token });
	}

	devices(): DeviceRecord[] {
		return all<{ token: string; environment: string }>(
			this.db,
			'SELECT token, environment FROM push_devices'
		).map((row) => ({
			token: row.token,
			environment: row.environment as DeviceRecord['environment']
		}));
	}

	/** False when the dedupe key was seen before and nothing was stored. */
	insert(n: {
		id: string;
		kind: string;
		title: string;
		body: string;
		url: string;
		dedupeKey: string | null;
		pushStatus: string;
		createdAt: string;
	}): boolean {
		return (
			run(
				this.db,
				`INSERT OR IGNORE INTO notifications (id, kind, title, body, url, dedupe_key, push_status, created_at)
				 VALUES (:id, :kind, :title, :body, :url, :dedupeKey, :pushStatus, :createdAt)`,
				n
			).changes > 0
		);
	}

	setPushStatus(id: string, pushStatus: string) {
		run(this.db, 'UPDATE notifications SET push_status = :pushStatus WHERE id = :id', {
			id,
			pushStatus
		});
	}

	list(limit: number): AppNotification[] {
		return all<NotificationRow>(
			this.db,
			'SELECT * FROM notifications ORDER BY created_at DESC, rowid DESC LIMIT :limit',
			{ limit }
		).map(toNotification);
	}

	unread(): number {
		return (
			one<{ n: number }>(this.db, 'SELECT COUNT(*) AS n FROM notifications WHERE read_at IS NULL')
				?.n ?? 0
		);
	}

	markRead(at: string, ids?: string[]) {
		if (!ids) {
			run(this.db, 'UPDATE notifications SET read_at = :at WHERE read_at IS NULL', { at });
			return;
		}
		for (const id of ids)
			run(this.db, 'UPDATE notifications SET read_at = :at WHERE id = :id AND read_at IS NULL', {
				id,
				at
			});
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
