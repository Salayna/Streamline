import type { Reminder, ReminderRepeat } from '#lib/shared/domain/types.ts';
import { all, run, type Db } from '../../db/connection.ts';

export interface ReminderRecord extends Reminder {
	/** The day of the month first asked for, so a monthly reminder does not drift after February. */
	anchorDay: number;
}

interface Row {
	id: string;
	text: string;
	date: string;
	time: string;
	repeat: string;
	anchor_day: number;
	created_at: string;
}

export class ReminderRepository {
	constructor(private readonly db: Db) {}

	insert(r: ReminderRecord) {
		run(
			this.db,
			`INSERT INTO reminders (id, text, date, time, repeat, anchor_day, created_at)
			 VALUES (:id, :text, :date, :time, :repeat, :anchorDay, :createdAt)`,
			{ ...r }
		);
	}

	/** Soonest first. */
	list(): ReminderRecord[] {
		return all<Row>(this.db, 'SELECT * FROM reminders ORDER BY date, time, created_at').map(
			(row) => ({
				id: row.id,
				text: row.text,
				date: row.date,
				time: row.time,
				repeat: row.repeat as ReminderRepeat,
				anchorDay: row.anchor_day,
				createdAt: row.created_at
			})
		);
	}

	reschedule(id: string, date: string) {
		run(this.db, 'UPDATE reminders SET date = :date WHERE id = :id', { id, date });
	}

	delete(id: string): boolean {
		return run(this.db, 'DELETE FROM reminders WHERE id = :id', { id }).changes > 0;
	}
}
