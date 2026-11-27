import { saveTemplateSchema, type SaveTemplateInput } from '#lib/shared/domain/schemas.ts';
import type { EpicDetail, EpicTemplate } from '#lib/shared/domain/types.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import { NotFoundError } from '../../core/errors.ts';
import { newId, now } from '../../core/ids.ts';
import { requireEpic } from '../../core/lookup.ts';
import type { EpicService } from '../epics/service.ts';
import type { TemplateRecord } from './repository.ts';

const summarize = ({ id, name, createdAt, data }: TemplateRecord): EpicTemplate => ({
	id,
	name,
	createdAt,
	taskCount: data.tasks?.length ?? 0,
	specCount:
		(data.specs?.length ?? 0) +
		(data.tasks ?? []).reduce((sum, task) => sum + (task.specs?.length ?? 0), 0)
});

/** An epic's plan, kept to start the next epic of the same kind. */
export class TemplateService {
	constructor(
		private readonly deps: ServiceDeps,
		private readonly epics: EpicService
	) {}

	list(): EpicTemplate[] {
		return this.deps.repos.templates.list().map(summarize);
	}

	#get(idOrName: string): TemplateRecord {
		const template = this.deps.repos.templates.find(idOrName);
		if (!template) throw new NotFoundError('Template', idOrName);
		return template;
	}

	/** Saving under an existing name replaces that template. Progress, ids and dates are not kept. */
	saveFromEpic(epicIdOrKey: string, input: SaveTemplateInput): EpicTemplate {
		const { name } = saveTemplateSchema.parse(input);
		const epic = requireEpic(this.deps.repos, epicIdOrKey);
		const detail: EpicDetail = this.epics.detail(epic.id);
		const { repos } = this.deps;
		const taskSpecs = (taskId: string) =>
			repos.specs
				.listByEpic(epic.id, taskId)
				.map((s) => ({ title: s.title, kind: s.kind, content: s.content }));
		const data = {
			title: epic.title,
			summary: epic.summary,
			tasks: detail.tasks
				.filter((t) => !t.cancelledAt)
				.map((t) => ({
					title: t.title,
					description: t.description,
					summary: t.summary,
					priority: t.priority,
					specs: taskSpecs(t.id)
				})),
			specs: repos.specs
				.listByEpic(epic.id, null)
				.map((s) => ({ title: s.title, kind: s.kind, content: s.content }))
		} as TemplateRecord['data'];
		const existing = repos.templates.find(name);
		if (existing) {
			repos.templates.replace(existing.id, data);
			return summarize({ ...existing, data });
		}
		const record: TemplateRecord = { id: newId(), name, data, createdAt: now() };
		repos.templates.insert(record);
		return summarize(record);
	}

	delete(idOrName: string) {
		this.deps.repos.templates.delete(this.#get(idOrName).id);
	}

	createEpic(
		projectIdOrKey: string,
		templateIdOrName: string,
		title: string | undefined,
		actor: string
	) {
		const template = this.#get(templateIdOrName);
		return this.epics.create(
			projectIdOrKey,
			{ ...template.data, title: title ?? template.data.title },
			actor
		);
	}
}
