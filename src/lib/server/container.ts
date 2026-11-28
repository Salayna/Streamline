import type { ServerConfig } from './config.ts';
import type { Db } from './db/connection.ts';
import type { Repositories, ServiceDeps } from './core/deps.ts';
import { EventBus } from './core/events.ts';
import { ActivityRepository } from './modules/activity/repository.ts';
import { ActivityService } from './modules/activity/service.ts';
import { ArtifactDataRepository } from './modules/artifact-data/repository.ts';
import { ArtifactDataService } from './modules/artifact-data/service.ts';
import { AttachmentRepository } from './modules/attachments/repository.ts';
import { AttachmentService } from './modules/attachments/service.ts';
import { ClaudeTranslator } from './modules/briefs/claude-translator.ts';
import { BriefService } from './modules/briefs/service.ts';
import { BusinessRepository } from './modules/business/repository.ts';
import { BusinessService } from './modules/business/service.ts';
import { TimeRepository } from './modules/time/repository.ts';
import { TimeService } from './modules/time/service.ts';
import { InvoiceRepository } from './modules/invoices/repository.ts';
import { InvoiceService } from './modules/invoices/service.ts';
import { TemplateRepository } from './modules/templates/repository.ts';
import { TemplateService } from './modules/templates/service.ts';
import { PlannerRepository } from './modules/planner/repository.ts';
import { PlannerService } from './modules/planner/service.ts';
import { AssistantRepository } from './modules/assistant/repository.ts';
import { AssistantService } from './modules/assistant/service.ts';
import { DailyBriefRepository } from './modules/daily-brief/repository.ts';
import { DailyBriefService } from './modules/daily-brief/service.ts';
import { HookRepository } from './modules/hooks/repository.ts';
import { HookService } from './modules/hooks/service.ts';
import { ApnsClient, type ApnsTransport } from './modules/notifications/apns.ts';
import { NotificationRepository } from './modules/notifications/repository.ts';
import { NotificationService } from './modules/notifications/service.ts';
import { ReminderRepository } from './modules/reminders/repository.ts';
import { ReminderService } from './modules/reminders/service.ts';
import { CommentRepository } from './modules/comments/repository.ts';
import { CommentService } from './modules/comments/service.ts';
import { EpicRepository } from './modules/epics/repository.ts';
import { EpicService } from './modules/epics/service.ts';
import { InboxRepository } from './modules/inbox/repository.ts';
import { InboxService } from './modules/inbox/service.ts';
import { ProfileRepository } from './modules/profile/repository.ts';
import { PresenceRepository } from './modules/presence/repository.ts';
import { isPresenceIgnored, PresenceService } from './modules/presence/service.ts';
import { ANONYMOUS_ACTORS } from '#lib/shared/domain/actors.ts';
import { ProfileService } from './modules/profile/service.ts';
import { ProjectRepository } from './modules/projects/repository.ts';
import { ProjectService } from './modules/projects/service.ts';
import { TicketSearchService } from './modules/search/service.ts';
import { QuestionRepository } from './modules/questions/repository.ts';
import { QuestionService } from './modules/questions/service.ts';
import { SessionRepository } from './modules/sessions/repository.ts';
import { SessionService } from './modules/sessions/service.ts';
import { SpecRepository } from './modules/specs/repository.ts';
import { SpecService } from './modules/specs/service.ts';
import { TaskRepository } from './modules/tasks/repository.ts';
import { TaskService } from './modules/tasks/service.ts';
import {
	createDefaultRegistry,
	type TicketProviderRegistry
} from './modules/ticketing/registry.ts';
import { ConnectionRepository } from './modules/ticketing/connection-repository.ts';
import { TicketingConnectionService } from './modules/ticketing/connections.ts';
import { createSecretBox, SECRET_KEY_ENV } from './crypto/secrets.ts';
import { SyncJobRepository } from './modules/ticketing/repository.ts';
import { TicketPullService } from './modules/ticketing/pull.ts';
import { TicketSyncService } from './modules/ticketing/service.ts';

export interface ContainerOptions {
	config: ServerConfig;
	env?: Record<string, string | undefined>;
	fetch?: typeof fetch;
	registry?: TicketProviderRegistry;
	clock?: () => number;
	/** Replaces the HTTP/2 connection to Apple, for tests. */
	apnsTransport?: ApnsTransport;
}

export function createContainer(
	db: Db,
	{
		config,
		env = process.env,
		fetch: fetchImpl = fetch,
		registry = createDefaultRegistry(),
		clock = Date.now,
		apnsTransport
	}: ContainerOptions
) {
	const repos: Repositories = {
		projects: new ProjectRepository(db),
		epics: new EpicRepository(db),
		tasks: new TaskRepository(db),
		comments: new CommentRepository(db),
		attachments: new AttachmentRepository(db),
		specs: new SpecRepository(db),
		artifactData: new ArtifactDataRepository(db),
		business: new BusinessRepository(db),
		time: new TimeRepository(db),
		invoices: new InvoiceRepository(db),
		templates: new TemplateRepository(db),
		planner: new PlannerRepository(db),
		notifications: new NotificationRepository(db),
		hooks: new HookRepository(db),
		dailyBriefs: new DailyBriefRepository(db),
		assistant: new AssistantRepository(db),
		reminders: new ReminderRepository(db),
		questions: new QuestionRepository(db),
		activity: new ActivityRepository(db),
		inbox: new InboxRepository(db),
		sessions: new SessionRepository(db),
		profile: new ProfileRepository(db),
		syncJobs: new SyncJobRepository(db),
		connections: new ConnectionRepository(db)
	};
	const deps: ServiceDeps = { db, repos, events: new EventBus() };

	const briefs = new BriefService(
		config.anthropicApiKey
			? new ClaudeTranslator(config.anthropicApiKey, config.anthropicModel)
			: null
	);
	const attachments = new AttachmentService(deps, config.attachmentsDir);
	// Rows cascade with their owner; the files are removed afterwards.
	for (const type of ['task.deleted', 'spec.deleted', 'epic.deleted'] as const) {
		deps.events.subscribe((event) => event.type === type && attachments.sweepOrphans());
	}
	const activity = new ActivityService(deps);
	const inbox = new InboxService(deps);
	const tasks = new TaskService(deps);
	const specs = new SpecService(deps, briefs);
	const profile = new ProfileService(deps);
	const presence = new PresenceService(new PresenceRepository(db), {
		clock,
		isIgnored: isPresenceIgnored(() => profile.get()?.name ?? null, ANONYMOUS_ACTORS)
	});
	const comments = new CommentService(deps);
	const epics = new EpicService(deps, tasks, specs);
	const connections = new TicketingConnectionService(
		deps,
		registry,
		createSecretBox(env[SECRET_KEY_ENV]),
		{ env, fetch: fetchImpl }
	);

	const time = new TimeService(deps);
	const notifications = new NotificationService(
		deps,
		config.apns ? new ApnsClient(config.apns, apnsTransport, clock) : null,
		time,
		clock
	);
	deps.events.subscribe((event) => {
		try {
			notifications.onEvent(event);
		} catch {
			// A failing notification must never break the change that caused it.
		}
	});

	const invoices = new InvoiceService(deps, specs);
	const planner = new PlannerService(deps, clock);
	const dailyBrief = new DailyBriefService(
		deps,
		notifications,
		tasks,
		invoices,
		planner,
		time,
		clock
	);
	const assistant = new AssistantService(deps, tasks, time, invoices, planner, dailyBrief);
	notifications.onCreated = (n) => assistant.postNotice(n);
	dailyBrief.onDelivered = (brief) => assistant.postBrief(brief);

	return {
		db,
		events: deps.events,
		notifications,
		dailyBrief,
		assistant,
		reminders: new ReminderService(deps, notifications, clock),
		hooks: new HookService(deps, notifications, clock),
		attachments,
		projects: new ProjectService(deps, () => attachments.sweepOrphans()),
		epics,
		tasks,
		comments,
		search: new TicketSearchService(deps),
		specs,
		artifactData: new ArtifactDataService(deps),
		business: new BusinessService(deps, clock),
		time,
		invoices,
		templates: new TemplateService(deps, epics),
		planner,
		questions: new QuestionService(deps),
		briefs,
		activity,
		inbox,
		sessions: new SessionService(deps, activity),
		profile,
		presence,
		connections,
		ticketPull: new TicketPullService(deps, connections, { tasks, epics, comments }, clock),
		ticketing: new TicketSyncService(deps, registry, connections, tasks, {
			env,
			fetch: fetchImpl,
			publicUrl: env.PM_PUBLIC_URL ?? null
		})
	};
}

export type Container = ReturnType<typeof createContainer>;
