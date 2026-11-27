import type { PipelineStage } from '#lib/shared/domain/constants.ts';
import type { Client, ProjectBusiness } from '#lib/shared/domain/types.ts';
import { all, one, run, type Db } from '../../db/connection.ts';

interface ClientRow {
	id: string;
	name: string;
	email: string | null;
	notes: string;
	rate_cents: number | null;
	currency: string;
	created_at: string;
	updated_at: string;
}

const toClient = (row: ClientRow): Client => ({
	id: row.id,
	name: row.name,
	email: row.email,
	notes: row.notes,
	rateCents: row.rate_cents,
	currency: row.currency,
	createdAt: row.created_at,
	updatedAt: row.updated_at
});

interface BusinessRow {
	project_id: string;
	client_id: string | null;
	share_token: string | null;
	budget_cents: number | null;
	stage: string;
}

const toBusiness = (row: BusinessRow): ProjectBusiness => ({
	projectId: row.project_id,
	clientId: row.client_id,
	budgetCents: row.budget_cents,
	stage: row.stage as PipelineStage,
	shareToken: row.share_token
});

export class BusinessRepository {
	constructor(private readonly db: Db) {}

	listClients(): Client[] {
		return all<ClientRow>(this.db, 'SELECT * FROM clients ORDER BY name COLLATE NOCASE').map(
			toClient
		);
	}

	findClient(id: string): Client | undefined {
		const row = one<ClientRow>(this.db, 'SELECT * FROM clients WHERE id = :id', { id });
		return row && toClient(row);
	}

	insertClient(client: Client) {
		run(
			this.db,
			`INSERT INTO clients (id, name, email, notes, rate_cents, currency, created_at, updated_at)
			 VALUES (:id, :name, :email, :notes, :rateCents, :currency, :createdAt, :updatedAt)`,
			{ ...client }
		);
	}

	updateClient(client: Client) {
		run(
			this.db,
			`UPDATE clients SET name = :name, email = :email, notes = :notes, rate_cents = :rateCents,
			 currency = :currency, updated_at = :updatedAt WHERE id = :id`,
			{
				id: client.id,
				name: client.name,
				email: client.email,
				notes: client.notes,
				rateCents: client.rateCents,
				currency: client.currency,
				updatedAt: client.updatedAt
			}
		);
	}

	deleteClient(id: string) {
		run(this.db, 'DELETE FROM clients WHERE id = :id', { id });
	}

	findBusiness(projectId: string): ProjectBusiness | undefined {
		const row = one<BusinessRow>(
			this.db,
			'SELECT * FROM project_business WHERE project_id = :projectId',
			{ projectId }
		);
		return row && toBusiness(row);
	}

	findBusinessByToken(token: string): ProjectBusiness | undefined {
		const row = one<BusinessRow>(
			this.db,
			'SELECT * FROM project_business WHERE share_token = :token',
			{ token }
		);
		return row && toBusiness(row);
	}

	findDigest(
		projectId: string
	): { markdown: string; draftedBy: string; draftedAt: string } | undefined {
		const row = one<{ markdown: string; drafted_by: string; drafted_at: string }>(
			this.db,
			'SELECT markdown, drafted_by, drafted_at FROM digest_drafts WHERE project_id = :projectId',
			{ projectId }
		);
		return row && { markdown: row.markdown, draftedBy: row.drafted_by, draftedAt: row.drafted_at };
	}

	saveDigest(projectId: string, markdown: string, draftedBy: string, draftedAt: string) {
		run(
			this.db,
			`INSERT INTO digest_drafts (project_id, markdown, drafted_by, drafted_at)
			 VALUES (:projectId, :markdown, :draftedBy, :draftedAt)
			 ON CONFLICT (project_id) DO UPDATE SET markdown = :markdown, drafted_by = :draftedBy, drafted_at = :draftedAt`,
			{ projectId, markdown, draftedBy, draftedAt }
		);
	}

	listBusiness(): ProjectBusiness[] {
		return all<BusinessRow>(this.db, 'SELECT * FROM project_business').map(toBusiness);
	}

	upsertBusiness(business: ProjectBusiness) {
		run(
			this.db,
			`INSERT INTO project_business (project_id, client_id, share_token, budget_cents, stage)
			 VALUES (:projectId, :clientId, :shareToken, :budgetCents, :stage)
			 ON CONFLICT (project_id) DO UPDATE SET client_id = :clientId, share_token = :shareToken,
			 budget_cents = :budgetCents, stage = :stage`,
			{ ...business }
		);
	}
}
