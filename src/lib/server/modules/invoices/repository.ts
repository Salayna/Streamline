import type { InvoiceKind, InvoiceStatus } from '#lib/shared/domain/constants.ts';
import type { InvoiceLine, ScopeChange } from '#lib/shared/domain/types.ts';
import { all, fromJson, one, run, toJson, type Db } from '../../db/connection.ts';

/** The stored document, before totals are computed. */
export interface InvoiceRecord {
	id: string;
	number: string;
	kind: InvoiceKind;
	status: InvoiceStatus;
	clientId: string | null;
	projectId: string | null;
	clientName: string | null;
	clientEmail: string | null;
	currency: string;
	issueDate: string;
	dueDate: string | null;
	lines: InvoiceLine[];
	taxPercent: number;
	notes: string;
	createdAt: string;
	updatedAt: string;
}

interface InvoiceRow {
	id: string;
	number: string;
	kind: string;
	status: string;
	client_id: string | null;
	project_id: string | null;
	client_name: string | null;
	client_email: string | null;
	currency: string;
	issue_date: string;
	due_date: string | null;
	lines: string;
	tax_percent: number;
	notes: string;
	created_at: string;
	updated_at: string;
}

const toRecord = (row: InvoiceRow): InvoiceRecord => ({
	id: row.id,
	number: row.number,
	kind: row.kind as InvoiceKind,
	status: row.status as InvoiceStatus,
	clientId: row.client_id,
	projectId: row.project_id,
	clientName: row.client_name,
	clientEmail: row.client_email,
	currency: row.currency,
	issueDate: row.issue_date,
	dueDate: row.due_date,
	lines: fromJson<InvoiceLine[]>(row.lines, []),
	taxPercent: row.tax_percent,
	notes: row.notes,
	createdAt: row.created_at,
	updatedAt: row.updated_at
});

interface ScopeRow {
	id: string;
	project_id: string;
	description: string;
	amount_cents: number;
	invoice_id: string | null;
	created_at: string;
}

const toScope = (row: ScopeRow): ScopeChange => ({
	id: row.id,
	projectId: row.project_id,
	description: row.description,
	amountCents: row.amount_cents,
	invoiceId: row.invoice_id,
	createdAt: row.created_at
});

export class InvoiceRepository {
	constructor(private readonly db: Db) {}

	list(projectId?: string): InvoiceRecord[] {
		return all<InvoiceRow>(
			this.db,
			`SELECT * FROM invoices ${projectId ? 'WHERE project_id = :projectId' : ''} ORDER BY issue_date DESC, number DESC`,
			projectId ? { projectId } : {}
		).map(toRecord);
	}

	find(id: string): InvoiceRecord | undefined {
		const row = one<InvoiceRow>(this.db, 'SELECT * FROM invoices WHERE id = :id', { id });
		return row && toRecord(row);
	}

	numberExists(number: string): boolean {
		return one(this.db, 'SELECT 1 FROM invoices WHERE number = :number', { number }) !== undefined;
	}

	countOfYear(kind: InvoiceKind, year: string): number {
		return (
			one<{ n: number }>(
				this.db,
				`SELECT COUNT(*) AS n FROM invoices WHERE kind = :kind AND substr(issue_date, 1, 4) = :year`,
				{ kind, year }
			)?.n ?? 0
		);
	}

	insert(invoice: InvoiceRecord) {
		run(
			this.db,
			`INSERT INTO invoices (id, number, kind, status, client_id, project_id, client_name, client_email, currency,
			 issue_date, due_date, lines, tax_percent, notes, created_at, updated_at)
			 VALUES (:id, :number, :kind, :status, :clientId, :projectId, :clientName, :clientEmail, :currency,
			 :issueDate, :dueDate, :lines, :taxPercent, :notes, :createdAt, :updatedAt)`,
			{ ...invoice, lines: toJson(invoice.lines) }
		);
	}

	update(invoice: InvoiceRecord) {
		run(
			this.db,
			`UPDATE invoices SET status = :status, issue_date = :issueDate, due_date = :dueDate, lines = :lines,
			 tax_percent = :taxPercent, notes = :notes, updated_at = :updatedAt WHERE id = :id`,
			{
				id: invoice.id,
				status: invoice.status,
				issueDate: invoice.issueDate,
				dueDate: invoice.dueDate,
				lines: toJson(invoice.lines),
				taxPercent: invoice.taxPercent,
				notes: invoice.notes,
				updatedAt: invoice.updatedAt
			}
		);
	}

	delete(id: string) {
		run(this.db, 'DELETE FROM invoices WHERE id = :id', { id });
	}

	/** Finished time not yet on an invoice, per task of a project. */
	unbilledTime(projectId: string): { key: string; title: string; minutes: number }[] {
		return all<{ key: string; title: string; minutes: number }>(
			this.db,
			`SELECT t.key AS key, t.title AS title, SUM(te.minutes) AS minutes
			 FROM time_entries te JOIN tasks t ON t.id = te.task_id JOIN epics e ON e.id = t.epic_id
			 WHERE e.project_id = :projectId AND te.minutes IS NOT NULL AND te.invoice_id IS NULL
			 GROUP BY t.id ORDER BY t.key`,
			{ projectId }
		);
	}

	markTimeBilled(projectId: string, invoiceId: string) {
		run(
			this.db,
			`UPDATE time_entries SET invoice_id = :invoiceId
			 WHERE minutes IS NOT NULL AND invoice_id IS NULL AND task_id IN
			 (SELECT t.id FROM tasks t JOIN epics e ON e.id = t.epic_id WHERE e.project_id = :projectId)`,
			{ projectId, invoiceId }
		);
	}

	listScope(projectId: string): ScopeChange[] {
		return all<ScopeRow>(
			this.db,
			'SELECT * FROM scope_changes WHERE project_id = :projectId ORDER BY created_at DESC',
			{ projectId }
		).map(toScope);
	}

	findScope(id: string): ScopeChange | undefined {
		const row = one<ScopeRow>(this.db, 'SELECT * FROM scope_changes WHERE id = :id', { id });
		return row && toScope(row);
	}

	insertScope(change: ScopeChange) {
		run(
			this.db,
			`INSERT INTO scope_changes (id, project_id, description, amount_cents, invoice_id, created_at)
			 VALUES (:id, :projectId, :description, :amountCents, :invoiceId, :createdAt)`,
			{ ...change }
		);
	}

	deleteScope(id: string) {
		run(this.db, 'DELETE FROM scope_changes WHERE id = :id', { id });
	}

	markScopeBilled(projectId: string, invoiceId: string) {
		run(
			this.db,
			'UPDATE scope_changes SET invoice_id = :invoiceId WHERE project_id = :projectId AND invoice_id IS NULL',
			{ projectId, invoiceId }
		);
	}
}
