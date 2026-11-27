import { randomBytes } from 'node:crypto';
import {
	saveDigestSchema,
	type SaveDigestInput,
	createClientSchema,
	projectBusinessSchema,
	updateClientSchema,
	type CreateClientInput,
	type ProjectBusinessInput,
	type UpdateClientInput
} from '#lib/shared/domain/schemas.ts';
import { computeProgress, taskOverallStatus } from '#lib/shared/domain/progress.ts';
import type { Client, ClientDigest, ProjectBusiness, ShareView } from '#lib/shared/domain/types.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import { InvalidInputError, NotFoundError } from '../../core/errors.ts';
import { newId, now } from '../../core/ids.ts';
import { requireProject } from '../../core/lookup.ts';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export class BusinessService {
	constructor(
		private readonly deps: ServiceDeps,
		private readonly clock: () => number = Date.now
	) {}

	listClients(): Client[] {
		return this.deps.repos.business.listClients();
	}

	getClient(id: string): Client {
		const client = this.deps.repos.business.findClient(id);
		if (!client) throw new NotFoundError('Client', id);
		return client;
	}

	createClient(input: CreateClientInput): Client {
		const data = createClientSchema.parse(input);
		const timestamp = now();
		const client: Client = { id: newId(), ...data, createdAt: timestamp, updatedAt: timestamp };
		this.deps.repos.business.insertClient(client);
		return client;
	}

	updateClient(id: string, input: UpdateClientInput): Client {
		const client = { ...this.getClient(id), ...updateClientSchema.parse(input), updatedAt: now() };
		this.deps.repos.business.updateClient(client);
		return client;
	}

	/** Projects keep their work; they just lose the client. */
	deleteClient(id: string) {
		this.getClient(id);
		this.deps.repos.business.deleteClient(id);
	}

	listBusiness(): ProjectBusiness[] {
		return this.deps.repos.business.listBusiness();
	}

	business(projectIdOrKey: string): ProjectBusiness {
		const project = requireProject(this.deps.repos, projectIdOrKey);
		return (
			this.deps.repos.business.findBusiness(project.id) ?? {
				projectId: project.id,
				clientId: null,
				budgetCents: null,
				stage: 'active',
				shareToken: null
			}
		);
	}

	setBusiness(projectIdOrKey: string, input: ProjectBusinessInput): ProjectBusiness {
		const { client, ...fields } = projectBusinessSchema.parse(input);
		const current = this.business(projectIdOrKey);
		if (client) this.getClient(client);
		const next: ProjectBusiness = {
			...current,
			...fields,
			clientId: client === undefined ? current.clientId : client
		};
		this.deps.repos.business.upsertBusiness(next);
		return next;
	}

	/** Turning sharing on keeps an existing link unless `rotate` asks for a new one; off removes it. */
	share(projectIdOrKey: string, enabled: boolean, rotate = false): ProjectBusiness {
		const current = this.business(projectIdOrKey);
		if (rotate && !enabled) throw new InvalidInputError('rotate needs enabled: true');
		const shareToken = !enabled
			? null
			: rotate || !current.shareToken
				? randomBytes(18).toString('base64url')
				: current.shareToken;
		const next = { ...current, shareToken };
		this.deps.repos.business.upsertBusiness(next);
		return next;
	}

	shareView(token: string): ShareView {
		const business = this.deps.repos.business.findBusinessByToken(token);
		if (!business) throw new NotFoundError('Page', token);
		return this.#view(business);
	}

	/** An agent writes the weekly update for the client (save_client_digest); it replaces the built one until the next draft. */
	saveDigest(projectIdOrKey: string, input: SaveDigestInput, actor: string): ClientDigest {
		const { markdown } = saveDigestSchema.parse(input);
		const project = requireProject(this.deps.repos, projectIdOrKey);
		const draftedAt = now();
		this.deps.repos.business.saveDigest(project.id, markdown, actor, draftedAt);
		return { markdown, source: 'agent', draftedBy: actor, draftedAt };
	}

	/** The agent's draft when there is one; otherwise a plain update built from the plan. */
	digest(projectIdOrKey: string): ClientDigest {
		const project = requireProject(this.deps.repos, projectIdOrKey);
		const draft = this.deps.repos.business.findDigest(project.id);
		if (draft) return { source: 'agent', ...draft };
		return {
			markdown: this.#autoDigest(project.id),
			source: 'auto',
			draftedBy: null,
			draftedAt: null
		};
	}

	#autoDigest(projectId: string): string {
		const view = this.#view(this.business(projectId));
		const lines = [`# ${view.projectName}: progress update`, '', `Overall: ${view.percent}% done.`];
		lines.push('', '## Shipped this week');
		lines.push(
			...(view.shippedThisWeek.length
				? view.shippedThisWeek.map((t) => `- ${t.title} (${t.epicTitle})`)
				: ['- Nothing finished this week.'])
		);
		if (view.waitingOnClient.length) {
			lines.push('', '## What I need from you');
			lines.push(
				...view.waitingOnClient.map((t) => `- ${t.title}${t.reason ? `: ${t.reason}` : ''}`)
			);
		}
		const inProgress = view.epics
			.flatMap((e) => e.tasks.filter((t) => t.status === 'in_progress'))
			.map((t) => `- ${t.title}`);
		if (inProgress.length) lines.push('', '## In progress', ...inProgress);
		return lines.join('\n');
	}

	/** Everything a client receives at the end: the project notes, each epic with its tasks and specs. */
	bundle(projectIdOrKey: string): string {
		const { repos } = this.deps;
		const project = requireProject(repos, projectIdOrKey);
		const lines = [`# Handover: ${project.name}`];
		if (project.description) lines.push('', project.description);
		const projectSpecs = repos.specs.listByProject(project.id);
		if (projectSpecs.length) {
			lines.push('', '## Project notes');
			for (const spec of projectSpecs) lines.push('', `### ${spec.title}`, '', spec.content);
		}
		for (const epic of repos.epics.listByProject(project.id).filter((e) => !e.archivedAt)) {
			const tasks = repos.tasks.listByEpic(epic.id).filter((t) => !t.cancelledAt);
			lines.push('', `## ${epic.title}`);
			if (epic.summary) lines.push('', epic.summary);
			lines.push(
				'',
				...tasks.map((t) => `- [${taskOverallStatus(t.stages) === 'done' ? 'x' : ' '}] ${t.title}`)
			);
			for (const spec of repos.specs.listByEpic(epic.id, null))
				lines.push('', `### ${spec.title}`, '', spec.content);
		}
		return lines.join('\n');
	}

	#view(business: ProjectBusiness): ShareView {
		const { repos } = this.deps;
		const project = requireProject(repos, business.projectId);
		const since = this.clock() - WEEK_MS;
		const epics = repos.epics.listByProject(project.id).filter((e) => !e.archivedAt);
		const allTasks = repos.tasks.listByProject(project.id).filter((t) => !t.cancelledAt);
		const view: ShareView = {
			projectName: project.name,
			clientName: business.clientId
				? (repos.business.findClient(business.clientId)?.name ?? null)
				: null,
			generatedAt: now(),
			percent: computeProgress(allTasks).percent,
			epics: [],
			calculatorHtml:
				repos.specs
					.listByProject(project.id)
					.find((s) => s.kind === 'artifact' && s.title === 'Quote calculator')?.content ?? null,
			shippedThisWeek: [],
			waitingOnClient: repos.tasks
				.listWaiting('client')
				.filter((w) => w.projectKey === project.key)
				.map((w) => ({ title: w.title, reason: w.reason, since: w.since }))
		};
		for (const epic of epics) {
			const tasks = repos.tasks.listByEpic(epic.id).filter((t) => !t.cancelledAt);
			view.epics.push({
				title: epic.title,
				percent: computeProgress(tasks).percent,
				tasks: tasks.map((t) => ({ title: t.title, status: taskOverallStatus(t.stages) }))
			});
			for (const t of tasks) {
				// shortcut: the last update date stands for the finish date; revisit if tasks need a real done time.
				if (taskOverallStatus(t.stages) === 'done' && Date.parse(t.updatedAt) >= since)
					view.shippedThisWeek.push({ title: t.title, epicTitle: epic.title });
			}
		}
		return view;
	}
}
