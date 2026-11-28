import type { BriefKind, DailyBrief } from '#lib/shared/domain/types.ts';
import { one, run, type Db } from '../../db/connection.ts';

interface Row {
	id: string;
	day: string;
	kind: string;
	title: string;
	summary: string;
	markdown: string;
	source: string;
	drafted_by: string | null;
	created_at: string;
	sent_at: string | null;
}

const toBrief = (row: Row): DailyBrief => ({
	id: row.id,
	day: row.day,
	kind: row.kind as BriefKind,
	title: row.title,
	summary: row.summary,
	markdown: row.markdown,
	source: row.source === 'agent' ? 'agent' : 'auto',
	draftedBy: row.drafted_by,
	createdAt: row.created_at,
	sentAt: row.sent_at
});

export class DailyBriefRepository {
	constructor(private readonly db: Db) {}

	find(day: string, kind: BriefKind): DailyBrief | undefined {
		const row = one<Row>(this.db, 'SELECT * FROM daily_briefs WHERE day = :day AND kind = :kind', {
			day,
			kind
		});
		return row && toBrief(row);
	}

	/** The newest brief of a day, whichever kind. */
	latestOfDay(day: string): DailyBrief | undefined {
		const row = one<Row>(
			this.db,
			'SELECT * FROM daily_briefs WHERE day = :day ORDER BY created_at DESC, rowid DESC LIMIT 1',
			{ day }
		);
		return row && toBrief(row);
	}

	upsert(brief: Omit<DailyBrief, 'sentAt'>) {
		run(
			this.db,
			`INSERT INTO daily_briefs (id, day, kind, title, summary, markdown, source, drafted_by, created_at)
			 VALUES (:id, :day, :kind, :title, :summary, :markdown, :source, :draftedBy, :createdAt)
			 ON CONFLICT (day, kind) DO UPDATE SET title = :title, summary = :summary, markdown = :markdown,
			 source = :source, drafted_by = :draftedBy, created_at = :createdAt`,
			brief
		);
	}

	markSent(day: string, kind: BriefKind, at: string) {
		run(this.db, 'UPDATE daily_briefs SET sent_at = :at WHERE day = :day AND kind = :kind', {
			day,
			kind,
			at
		});
	}
}
