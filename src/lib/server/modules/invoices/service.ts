import {
	createInvoiceSchema,
	scopeChangeSchema,
	updateInvoiceSchema,
	type CreateInvoiceInput,
	type ScopeChangeInput,
	type UpdateInvoiceInput
} from '#lib/shared/domain/schemas.ts';
import type { Invoice, InvoiceLine, ScopeChange } from '#lib/shared/domain/types.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import { ConflictError, InvalidInputError, NotFoundError } from '../../core/errors.ts';
import { newId, now } from '../../core/ids.ts';
import { requireEpic, requireProject } from '../../core/lookup.ts';
import type { SpecService } from '../specs/service.ts';
import { quoteCalculatorHtml } from './calculator.ts';
import type { InvoiceRecord } from './repository.ts';

const lineCents = (line: InvoiceLine) => Math.round(line.quantity * line.unitCents);

export function withTotals(record: InvoiceRecord): Invoice {
	const subtotalCents = record.lines.reduce((sum, line) => sum + lineCents(line), 0);
	const taxCents = Math.round((subtotalCents * record.taxPercent) / 100);
	return { ...record, subtotalCents, taxCents, totalCents: subtotalCents + taxCents };
}

export const CALCULATOR_TITLE = 'Quote calculator';

export class InvoiceService {
	constructor(
		private readonly deps: ServiceDeps,
		private readonly specs: SpecService
	) {}

	list(projectIdOrKey?: string): Invoice[] {
		const projectId = projectIdOrKey
			? requireProject(this.deps.repos, projectIdOrKey).id
			: undefined;
		return this.deps.repos.invoices.list(projectId).map(withTotals);
	}

	/** Sent invoices nobody paid and sent quotes nobody accepted, oldest first. */
	awaiting(): Invoice[] {
		return this.deps.repos.invoices
			.list()
			.filter((r) => r.status === 'sent')
			.sort((a, b) => a.issueDate.localeCompare(b.issueDate))
			.map(withTotals);
	}

	get(id: string): Invoice {
		return withTotals(this.#record(id));
	}

	#record(id: string): InvoiceRecord {
		const record = this.deps.repos.invoices.find(id);
		if (!record) throw new NotFoundError('Invoice', id);
		return record;
	}

	#number(kind: 'invoice' | 'quote', issueDate: string) {
		const year = issueDate.slice(0, 4);
		const prefix = kind === 'quote' ? 'Q-' : '';
		let seq = this.deps.repos.invoices.countOfYear(kind, year) + 1;
		while (
			this.deps.repos.invoices.numberExists(`${prefix}${year}-${String(seq).padStart(3, '0')}`)
		)
			seq++;
		return `${prefix}${year}-${String(seq).padStart(3, '0')}`;
	}

	create(input: CreateInvoiceInput): Invoice {
		const data = createInvoiceSchema.parse(input);
		const { repos } = this.deps;
		const project = data.project ? requireProject(repos, data.project) : null;
		const clientId =
			data.client ?? (project ? repos.business.findBusiness(project.id)?.clientId : null) ?? null;
		const client = clientId ? repos.business.findClient(clientId) : undefined;
		if (clientId && !client) throw new NotFoundError('Client', clientId);
		const issueDate = data.issueDate ?? now().slice(0, 10);
		const timestamp = now();
		const record: InvoiceRecord = {
			id: newId(),
			number: this.#number(data.kind, issueDate),
			kind: data.kind,
			status: 'draft',
			clientId,
			projectId: project?.id ?? null,
			clientName: client?.name ?? null,
			clientEmail: client?.email ?? null,
			currency: client?.currency ?? 'EUR',
			issueDate,
			dueDate: data.dueDate ?? null,
			lines: data.lines,
			taxPercent: data.taxPercent,
			notes: data.notes,
			createdAt: timestamp,
			updatedAt: timestamp
		};
		repos.invoices.insert(record);
		if (project && data.kind === 'quote') this.#advanceProject(project.id, ['lead'], 'quoted');
		return withTotals(record);
	}

	/** A quote whose lines are the epic's tasks at their estimates and the client's rate, and whose notes carry the scope. */
	createQuoteFromEpic(epicIdOrKey: string): Invoice {
		const { repos } = this.deps;
		const epic = requireEpic(repos, epicIdOrKey);
		const project = requireProject(repos, epic.projectId);
		const business = repos.business.findBusiness(project.id);
		const client = business?.clientId ? repos.business.findClient(business.clientId) : undefined;
		const rateCents = client?.rateCents ?? 0;
		const lines: InvoiceLine[] = repos.tasks
			.listByEpic(epic.id)
			.filter((t) => !t.cancelledAt)
			.map((t) => ({
				description: t.title,
				quantity: Math.round(((repos.time.estimate(t.id) ?? 0) / 60) * 100) / 100,
				unitCents: rateCents
			}));
		if (lines.length === 0) throw new ConflictError(`Epic ${epic.key} has no tasks to quote`);
		const specTitles = repos.specs.listByEpic(epic.id).map((s) => `- ${s.title}`);
		const notes = [
			`Scope: ${epic.title}`,
			epic.summary,
			specTitles.length ? `Covered by:\n${specTitles.join('\n')}` : ''
		]
			.filter(Boolean)
			.join('\n\n');
		return this.create({ project: project.key, kind: 'quote', lines, notes });
	}

	/** A small page the client can open: the epics as options, toggled to see the price. Kept as an artifact of the project. */
	publishCalculator(projectIdOrKey: string, actor: string) {
		const { repos } = this.deps;
		const project = requireProject(repos, projectIdOrKey);
		const business = repos.business.findBusiness(project.id);
		const client = business?.clientId ? repos.business.findClient(business.clientId) : undefined;
		const rateCents = client?.rateCents ?? 0;
		const options = repos.epics
			.listByProject(project.id)
			.filter((e) => !e.archivedAt)
			.map((epic) => {
				const minutes = repos.tasks
					.listByEpic(epic.id)
					.filter((t) => !t.cancelledAt)
					.reduce((sum, t) => sum + (repos.time.estimate(t.id) ?? 0), 0);
				return { title: epic.title, cents: Math.round((minutes / 60) * rateCents) };
			});
		const content = quoteCalculatorHtml(project.name, client?.currency ?? 'EUR', options);
		const existing = repos.specs
			.listByProject(project.id)
			.find((s) => s.kind === 'artifact' && s.title === CALCULATOR_TITLE);
		return existing
			? this.specs.update(existing.id, { content }, actor)
			: this.specs.createForProject(
					project.key,
					{ title: CALCULATOR_TITLE, kind: 'artifact', content },
					actor
				);
	}

	/** Bills the finished time nobody paid for yet, plus the scope changes, and marks them billed. */
	createFromTime(projectIdOrKey: string): Invoice {
		const { repos } = this.deps;
		const project = requireProject(repos, projectIdOrKey);
		const business = repos.business.findBusiness(project.id);
		const client = business?.clientId ? repos.business.findClient(business.clientId) : undefined;
		if (!client) throw new InvalidInputError('Give the project a client first');
		if (client.rateCents === null)
			throw new InvalidInputError(`Set an hourly rate on ${client.name} first`);

		const lines: InvoiceLine[] = repos.invoices.unbilledTime(project.id).map((row) => ({
			description: `${row.key} ${row.title}`,
			quantity: Math.round((row.minutes / 60) * 100) / 100,
			unitCents: client.rateCents!
		}));
		for (const change of repos.invoices.listScope(project.id).filter((c) => !c.invoiceId))
			lines.push({ description: change.description, quantity: 1, unitCents: change.amountCents });
		if (lines.length === 0) throw new ConflictError('There is no unbilled time or scope change');

		const invoice = this.create({ project: project.key, kind: 'invoice', lines });
		repos.invoices.markTimeBilled(project.id, invoice.id);
		repos.invoices.markScopeBilled(project.id, invoice.id);
		return invoice;
	}

	update(id: string, input: UpdateInvoiceInput): Invoice {
		const fields = updateInvoiceSchema.parse(input);
		const current = this.#record(id);
		if (fields.status === 'paid' && current.kind === 'quote')
			throw new InvalidInputError('A quote is accepted, not paid');
		if (fields.status === 'accepted' && current.kind === 'invoice')
			throw new InvalidInputError('An invoice is paid, not accepted');
		const next: InvoiceRecord = { ...current, ...fields, updatedAt: now() };
		this.deps.repos.invoices.update(next);
		if (fields.status === 'accepted' && current.projectId)
			this.#advanceProject(current.projectId, ['lead', 'quoted'], 'active');
		return withTotals(next);
	}

	delete(id: string) {
		this.#record(id);
		this.deps.repos.invoices.delete(id);
	}

	#advanceProject(projectId: string, from: string[], to: 'quoted' | 'active') {
		const { business } = this.deps.repos;
		const current = business.findBusiness(projectId) ?? {
			projectId,
			clientId: null,
			budgetCents: null,
			stage: 'active' as const,
			shareToken: null
		};
		if (from.includes(current.stage)) business.upsertBusiness({ ...current, stage: to });
	}

	listScope(projectIdOrKey: string): ScopeChange[] {
		return this.deps.repos.invoices.listScope(requireProject(this.deps.repos, projectIdOrKey).id);
	}

	addScope(projectIdOrKey: string, input: ScopeChangeInput): ScopeChange {
		const data = scopeChangeSchema.parse(input);
		const project = requireProject(this.deps.repos, projectIdOrKey);
		const change: ScopeChange = {
			id: newId(),
			projectId: project.id,
			...data,
			invoiceId: null,
			createdAt: now()
		};
		this.deps.repos.invoices.insertScope(change);
		return change;
	}

	deleteScope(id: string) {
		if (!this.deps.repos.invoices.findScope(id)) throw new NotFoundError('Scope change', id);
		this.deps.repos.invoices.deleteScope(id);
	}
}
