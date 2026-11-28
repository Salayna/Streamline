import type { Db } from '../db/connection.ts';
import type { ActivityRepository } from '../modules/activity/repository.ts';
import type { ArtifactDataRepository } from '../modules/artifact-data/repository.ts';
import type { AttachmentRepository } from '../modules/attachments/repository.ts';
import type { BusinessRepository } from '../modules/business/repository.ts';
import type { TimeRepository } from '../modules/time/repository.ts';
import type { InvoiceRepository } from '../modules/invoices/repository.ts';
import type { TemplateRepository } from '../modules/templates/repository.ts';
import type { PlannerRepository } from '../modules/planner/repository.ts';
import type { NotificationRepository } from '../modules/notifications/repository.ts';
import type { HookRepository } from '../modules/hooks/repository.ts';
import type { DailyBriefRepository } from '../modules/daily-brief/repository.ts';
import type { AssistantRepository } from '../modules/assistant/repository.ts';
import type { ReminderRepository } from '../modules/reminders/repository.ts';
import type { CommentRepository } from '../modules/comments/repository.ts';
import type { EpicRepository } from '../modules/epics/repository.ts';
import type { InboxRepository } from '../modules/inbox/repository.ts';
import type { ProfileRepository } from '../modules/profile/repository.ts';
import type { ProjectRepository } from '../modules/projects/repository.ts';
import type { QuestionRepository } from '../modules/questions/repository.ts';
import type { SessionRepository } from '../modules/sessions/repository.ts';
import type { SpecRepository } from '../modules/specs/repository.ts';
import type { TaskRepository } from '../modules/tasks/repository.ts';
import type { ConnectionRepository } from '../modules/ticketing/connection-repository.ts';
import type { SyncJobRepository } from '../modules/ticketing/repository.ts';
import type { EventBus } from './events.ts';

export interface Repositories {
	projects: ProjectRepository;
	epics: EpicRepository;
	tasks: TaskRepository;
	comments: CommentRepository;
	attachments: AttachmentRepository;
	specs: SpecRepository;
	artifactData: ArtifactDataRepository;
	business: BusinessRepository;
	time: TimeRepository;
	invoices: InvoiceRepository;
	templates: TemplateRepository;
	planner: PlannerRepository;
	notifications: NotificationRepository;
	hooks: HookRepository;
	dailyBriefs: DailyBriefRepository;
	assistant: AssistantRepository;
	reminders: ReminderRepository;
	questions: QuestionRepository;
	activity: ActivityRepository;
	inbox: InboxRepository;
	sessions: SessionRepository;
	profile: ProfileRepository;
	syncJobs: SyncJobRepository;
	connections: ConnectionRepository;
}

export interface ServiceDeps {
	db: Db;
	repos: Repositories;
	events: EventBus;
}
