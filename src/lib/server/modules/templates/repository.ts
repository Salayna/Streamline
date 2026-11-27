import type { CreateEpicInput } from '#lib/shared/domain/schemas.ts';
import { all, fromJson, one, run, toJson, type Db } from '../../db/connection.ts';

export interface TemplateRecord {
	id: string;
	name: string;
	data: CreateEpicInput;
	createdAt: string;
}

interface Row {
	id: string;
	name: string;
	data: string;
	created_at: string;
}

const toRecord = (row: Row): TemplateRecord => ({
	id: row.id,
	name: row.name,
	data: fromJson<CreateEpicInput>(row.data, { title: '' } as CreateEpicInput),
	createdAt: row.created_at
});

export class TemplateRepository {
	constructor(private readonly db: Db) {}

	list(): TemplateRecord[] {
		return all<Row>(this.db, 'SELECT * FROM epic_templates ORDER BY name COLLATE NOCASE').map(
			toRecord
		);
	}

	find(id: string): TemplateRecord | undefined {
		const row = one<Row>(this.db, 'SELECT * FROM epic_templates WHERE id = :id OR name = :id', {
			id
		});
		return row && toRecord(row);
	}

	insert(template: TemplateRecord) {
		run(
			this.db,
			'INSERT INTO epic_templates (id, name, data, created_at) VALUES (:id, :name, :data, :createdAt)',
			{
				id: template.id,
				name: template.name,
				data: toJson(template.data),
				createdAt: template.createdAt
			}
		);
	}

	replace(id: string, data: CreateEpicInput) {
		run(this.db, 'UPDATE epic_templates SET data = :data WHERE id = :id', {
			id,
			data: toJson(data)
		});
	}

	delete(id: string) {
		run(this.db, 'DELETE FROM epic_templates WHERE id = :id', { id });
	}
}
