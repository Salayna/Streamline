import type {
	CodingLevel,
	Effort,
	MappingKey,
	Priority,
	ProfileRole,
	QuestionStatus,
	SpecKind,
	Stage,
	InvoiceKind,
	InvoiceStatus,
	PipelineStage,
	SyncJobStatus,
	WaitingOn,
	WorkStatus
} from './constants.ts';

export type ISODate = string;

export interface ExternalRef {
	provider: string;
	key: string;
	url: string | null;
}

export interface MappedState {
	id: string;
	name: string;
}

export type StatusMapping = Partial<Record<MappingKey, MappedState>>;

export interface ProjectTicketing {
	connectionId: string | null;
	/** Provider of the selected connection. */
	provider: string | null;
	/** Project-level provider fields, such as a Plane project id. */
	target: Record<string, string>;
	statusMapping: StatusMapping;
	autoSync: boolean;
	autoPull: boolean;
	pullMinutes: 5 | 10;
}

export type SecretSource = 'stored' | 'env' | 'none';

/** A custom header of a connection. Only the name is exposed; the value is stored encrypted. */
export interface TicketingConnectionHeader {
	name: string;
	hasValue: boolean;
}

/** A configured account in an external ticketing system. The secret itself is never exposed. */
export interface TicketingConnection {
	id: string;
	name: string;
	provider: string;
	settings: Record<string, string>;
	/** True when an encrypted API key is stored for this connection. */
	hasSecret: boolean;
	secretSource: SecretSource;
	/** An API key is stored but cannot be decrypted: the server secret key changed or is missing. */
	secretUnreadable: boolean;
	/** Custom headers are stored but cannot be decrypted. `headers` is empty in that case. */
	headersUnreadable: boolean;
	headers: TicketingConnectionHeader[];
	usedBy: { key: string; name: string }[];
	createdAt: ISODate;
	updatedAt: ISODate;
}

export interface TicketingState {
	id: string;
	name: string;
	group?: string;
}

export interface Project {
	id: string;
	key: string;
	name: string;
	description: string;
	ticketing: ProjectTicketing;
	position: number;
	createdAt: ISODate;
	updatedAt: ISODate;
}

export interface Epic {
	specsApprovedAt: ISODate | null;
	specsApprovedBy: string | null;
	archivedAt: ISODate | null;
	id: string;
	projectId: string;
	key: string;
	title: string;
	summary: string;
	externalRef: ExternalRef | null;
	targetDate: ISODate | null;
	position: number;
	createdAt: ISODate;
	updatedAt: ISODate;
}

export type StageStatuses = Record<Stage, WorkStatus>;

export interface Task {
	id: string;
	epicId: string;
	key: string;
	title: string;
	description: string;
	summary: string;
	priority: Priority;
	assignee: string | null;
	stages: StageStatuses;
	externalRef: ExternalRef | null;
	position: number;
	/** Number of comments on the task. */
	commentCount: number;
	/** Cancelled tasks stay visible but are left out of progress. */
	cancelledAt: ISODate | null;
	/** Blocked tasks refuse stage changes until a person unblocks them. */
	blockedAt: ISODate | null;
	blockedBy: string | null;
	blockReason: string | null;
	/** Who a blocked task waits on. */
	waitingOn: WaitingOn | null;
	createdAt: ISODate;
	updatedAt: ISODate;
}

export interface InvoiceLine {
	description: string;
	/** Days of work or units; fractions allowed. */
	quantity: number;
	/** Set when quantity counts days of work. */
	unit?: 'day';
	unitCents: number;
}

export interface Invoice {
	id: string;
	number: string;
	kind: InvoiceKind;
	status: InvoiceStatus;
	clientId: string | null;
	projectId: string | null;
	/** Copied when the document is made, so it does not change if the client is edited later. */
	clientName: string | null;
	clientEmail: string | null;
	currency: string;
	issueDate: ISODate;
	dueDate: ISODate | null;
	lines: InvoiceLine[];
	taxPercent: number;
	notes: string;
	subtotalCents: number;
	taxCents: number;
	totalCents: number;
	createdAt: ISODate;
	updatedAt: ISODate;
}

export interface ScopeChange {
	id: string;
	projectId: string;
	description: string;
	amountCents: number;
	invoiceId: string | null;
	createdAt: ISODate;
}

/** Agent work on a task that nobody logged time for yet. */
export interface TimeSuggestion {
	sessionId: string;
	actor: string;
	taskKey: string;
	taskTitle: string;
	epicKey: string;
	projectKey: string;
	minutes: number;
	at: ISODate;
}

export interface ClientDigest {
	markdown: string;
	/** agent: written by an agent with save_client_digest; auto: built from the plan and the waiting tasks. */
	source: 'agent' | 'auto';
	draftedBy: string | null;
	draftedAt: ISODate | null;
}

export interface PlannedTask {
	key: string;
	title: string;
	epicKey: string;
	projectKey: string;
	projectName: string;
	clientName: string | null;
}

export interface PlanWeek {
	days: { day: string; planned: PlannedTask[]; trackedMinutes: number }[];
	/** Clients with an active project, against how many you chose to juggle. */
	activeClients: { names: string[]; cap: number };
}

export type NotificationKind =
	'needs_you' | 'time_to_log' | 'webhook' | 'brief' | 'reminder' | 'test';

export type ReminderRepeat = 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly';

export interface Reminder {
	id: string;
	text: string;
	/** The next day it fires, YYYY-MM-DD in the notification time zone. */
	date: string;
	/** HH:MM. */
	time: string;
	repeat: ReminderRepeat;
	createdAt: ISODate;
}

export interface AppNotification {
	id: string;
	kind: NotificationKind;
	title: string;
	body: string;
	/** App path to open, e.g. /task/SHOP-1. */
	url: string;
	createdAt: ISODate;
	readAt: ISODate | null;
	/** sent, quiet, not_configured, no_devices or failed: reason. */
	pushStatus: string;
}

/** An inbound webhook: anything that POSTs JSON to /hooks/<token> becomes a notification. */
export interface Hook {
	id: string;
	name: string;
	token: string;
	/** Text with {{path.to.field}} placeholders filled from the posted JSON; empty uses a default. */
	titleTemplate: string;
	bodyTemplate: string;
	/** An app path such as /task/SHOP-1; anything else opens Home. */
	urlTemplate: string;
	/** True when posts must carry a valid HMAC signature. */
	signed: boolean;
	enabled: boolean;
	createdAt: ISODate;
	lastReceivedAt: ISODate | null;
	receivedCount: number;
}

export type BriefKind = 'morning' | 'evening';

export interface ChatAction {
	label: string;
	/** What tapping it says, as if you had typed it. */
	say: string;
}

export interface ChatLink {
	label: string;
	/** An app path such as /task/SHOP-1. */
	path: string;
}

/** One message in the assistant conversation. */
export interface ChatMessage {
	id: string;
	role: 'user' | 'assistant';
	/** text: a reply; brief: a daily brief; notice: something Streamline noticed; pending: left for your agent. */
	kind: 'text' | 'brief' | 'notice' | 'pending';
	text: string;
	actions: ChatAction[];
	links: ChatLink[];
	createdAt: ISODate;
}

export interface ChatThread {
	messages: ChatMessage[];
	/** Prompts to start with when the thread is empty. */
	suggestions: string[];
}

/** The day's brief: a short push line and the full text. */
export interface DailyBrief {
	id: string;
	day: string;
	kind: BriefKind;
	title: string;
	summary: string;
	markdown: string;
	/** auto: built from your data; agent: written by an agent with save_brief. */
	source: 'auto' | 'agent';
	draftedBy: string | null;
	createdAt: ISODate;
	sentAt: ISODate | null;
}

export interface NotificationSettings {
	needsYou: boolean;
	timeToLog: boolean;
	morningBrief: boolean;
	/** HH:MM in timezone. */
	morningTime: string;
	eveningWrap: boolean;
	eveningTime: string;
	quietEnabled: boolean;
	/** HH:MM in timezone. */
	quietStart: string;
	quietEnd: string;
	timezone: string;
}

export interface NotificationStatus {
	/** True when Apple push credentials are set on the server. */
	pushConfigured: boolean;
	devices: number;
	unread: number;
}

export interface EpicTemplate {
	id: string;
	name: string;
	createdAt: ISODate;
	taskCount: number;
	specCount: number;
}

export interface TimeEntry {
	id: string;
	taskId: string;
	startedAt: ISODate;
	/** Null while the timer runs. */
	endedAt: ISODate | null;
	minutes: number | null;
	note: string;
	source: 'timer' | 'manual';
}

/** The running timer, with the task it belongs to. */
export interface RunningTimer {
	entryId: string;
	startedAt: ISODate;
	taskKey: string;
	taskTitle: string;
	epicKey: string;
	projectKey: string;
}

export interface ProjectTime {
	minutes: number;
	rateCents: number | null;
	currency: string;
	/** Minutes times the client's rate, in cents; null without a rate. */
	valueCents: number | null;
	budgetCents: number | null;
	/** Share of the budget the tracked time is worth, in percent; null without a budget or rate. */
	budgetUsedPercent: number | null;
	progressPercent: number;
	/** Estimates of the tasks that have one, and the time tracked on those same tasks. */
	estimateMinutes: number;
	trackedOnEstimatedMinutes: number;
	byTask: { key: string; title: string; minutes: number }[];
}

export interface Client {
	id: string;
	name: string;
	email: string | null;
	notes: string;
	/** Day rate in cents of the currency. */
	rateCents: number | null;
	currency: string;
	createdAt: ISODate;
	updatedAt: ISODate;
}

/** What a freelancer tracks about a project besides the work: who pays, how much, where it stands. */
export interface ProjectBusiness {
	projectId: string;
	clientId: string | null;
	budgetCents: number | null;
	stage: PipelineStage;
	/** Set while the client status page is shared; the page lives at /share/<token>. */
	shareToken: string | null;
}

/** What the public client status page shows; nothing internal. */
export interface ShareView {
	projectName: string;
	clientName: string | null;
	generatedAt: ISODate;
	percent: number;
	epics: {
		title: string;
		percent: number;
		tasks: { title: string; status: WorkStatus }[];
	}[];
	shippedThisWeek: { title: string; epicTitle: string }[];
	waitingOnClient: { title: string; reason: string | null; since: ISODate }[];
	/** The project's quote calculator page, when one is published. */
	calculatorHtml: string | null;
}

/** A task you could work on now. */
export interface FocusItem {
	key: string;
	title: string;
	epicKey: string;
	projectKey: string;
	projectName: string;
	status: WorkStatus;
}

export interface Focus {
	/** Best first: what is already started, then what is next in line. */
	candidates: FocusItem[];
	/** Tasks in progress across all projects. */
	activeCount: number;
}

/** A blocked task, with where it lives, for the Waiting lists. */
export interface WaitingItem {
	key: string;
	title: string;
	epicKey: string;
	projectKey: string;
	projectName: string;
	waitingOn: WaitingOn | null;
	reason: string | null;
	since: ISODate;
}

export interface TaskComment {
	id: string;
	taskId: string;
	author: string;
	/** Fixed when written, so a profile rename keeps a person's comments theirs. */
	authorKind: 'human' | 'agent';
	/** Markdown. */
	body: string;
	createdAt: ISODate;
	updatedAt: ISODate;
}

export interface HumanBrief {
	summary: string;
	whyItMatters: string;
	whatChanges: string[];
	acceptance: string[];
	risks: string[];
	openQuestions: string[];
	glossary: { term: string; meaning: string }[];
	effort: Effort;
	readingMinutes: number;
	source: string;
	generatedAt: ISODate;
}

export interface Spec {
	id: string;
	/** Null for a project spec. */
	epicId: string | null;
	/** Set only for a project spec. */
	projectId: string | null;
	taskId: string | null;
	title: string;
	kind: SpecKind;
	content: string;
	brief: HumanBrief | null;
	position: number;
	/** Set when a person has opened the spec in the dashboard; cleared when its content changes. */
	viewedAt: ISODate | null;
	createdAt: ISODate;
	updatedAt: ISODate;
}

/** What a visitor of a public spec link sees: nothing about the project it belongs to. */
export interface SharedSpec {
	title: string;
	kind: SpecKind;
	content: string;
	updatedAt: ISODate;
}

export interface QuestionMessage {
	id: string;
	questionId: string;
	author: string;
	/** Markdown. */
	body: string;
	createdAt: ISODate;
}

export interface EpicQuestion {
	id: string;
	epicId: string;
	position: number;
	/** Markdown. */
	question: string;
	/** Markdown. */
	context: string | null;
	/** Suggested answers. */
	options: string[];
	status: QuestionStatus;
	answer: string | null;
	askedBy: string;
	answeredBy: string | null;
	createdAt: ISODate;
	answeredAt: ISODate | null;
	/** Replies to the thread, oldest first. */
	messages: QuestionMessage[];
}

export interface SpecVersion {
	version: number;
	title: string;
	content: string;
	createdAt: ISODate;
	current: boolean;
}

export type SpecSummary = Omit<Spec, 'content' | 'brief'> & { hasBrief: boolean };

export interface Page<T> {
	items: T[];
	total: number;
}

export interface PageView<T> extends Page<T> {
	page: number;
	pageCount: number;
	pageSize: number;
}

export interface Activity {
	id: string;
	projectId: string;
	epicId: string | null;
	taskId: string | null;
	actor: string;
	action: string;
	message: string;
	data: Record<string, unknown>;
	/** The external ticket of the task, or of the epic for epic events, when one is linked. */
	ticket?: ExternalRef;
	/** Keys of what moved, for links; each is null once that entity is deleted, and the whole target is null when the project is gone. */
	target: { projectKey: string; epicKey: string | null; taskKey: string | null } | null;
	/** The agent session that made the change; null for the dashboard, the REST API and older entries. */
	sessionId: string | null;
	createdAt: ISODate;
}

export interface SessionRecap {
	stageChanges: number;
	/** Tasks whose last stage (deploy) was moved to done. */
	tasksDone: number;
	tasksCreated: number;
	epicsCreated: number;
	specsAdded: number;
	specsUpdated: number;
	threadsOpened: number;
	replies: number;
	answers: number;
	images: number;
}

export interface SessionSummary {
	id: string;
	actor: string;
	clientName: string | null;
	clientVersion: string | null;
	/** The GitHub project (owner/repo) the agent registered for. */
	repo: string | null;
	/** The role name the agent registered with. */
	name: string | null;
	role: string | null;
	/** Markdown recap written by the agent. */
	summary: string | null;
	startedAt: ISODate;
	lastSeenAt: ISODate;
	endedAt: ISODate | null;
	activityCount: number;
	projects: { id: string; key: string; name: string }[];
	recap: SessionRecap;
}

export interface SyncJob {
	id: string;
	projectId: string;
	epicId: string | null;
	taskId: string | null;
	provider: string;
	operation: string;
	payload: Record<string, unknown>;
	status: SyncJobStatus;
	attempts: number;
	lastError: string | null;
	/** Non-fatal remark about a successful push, e.g. that a mapped state was missing. */
	message: string | null;
	createdAt: ISODate;
	updatedAt: ISODate;
}

export interface StatusCounts {
	todo: number;
	in_progress: number;
	done: number;
	total: number;
	percent: number;
}

export interface Progress {
	stages: Record<Stage, StatusCounts>;
	percent: number;
	status: WorkStatus;
	/** The earliest stage that is not finished, or null when everything shipped. */
	currentStage: Stage | null;
}

export interface EpicSummary extends Epic {
	progress: Progress;
	taskCount: number;
	openQuestions: number;
	questionCount: number;
	/** True when the epic has specs, so its tasks need an approval to start. */
	specsRequired: boolean;
}

export interface EpicDetail extends Epic {
	project: Pick<Project, 'id' | 'key' | 'name'>;
	progress: Progress;
	tasks: Task[];
	specs: SpecSummary[];
	questions: EpicQuestion[];
	openQuestions: number;
	questionCount: number;
	/** True when the epic has specs, so its tasks need an approval to start. */
	specsRequired: boolean;
}

export interface ProjectSummary extends Project {
	epicCount: number;
	progress: Progress;
}

export interface TaskDetail extends Task {
	epic: Pick<
		Epic,
		'id' | 'key' | 'title' | 'projectId' | 'externalRef' | 'specsApprovedAt' | 'specsApprovedBy'
	>;
	project: Pick<Project, 'id' | 'key' | 'name'>;
	specs: SpecSummary[];
	comments: TaskComment[];
}

export interface ProviderSetting {
	name: string;
	label: string;
	required: boolean;
	/** connection: shared by every project using the connection; project: set per project. */
	scope: 'connection' | 'project';
	placeholder?: string;
	help?: string;
	/** The value can be picked from the external system's projects (list_ticketing_projects). */
	picker?: 'projects';
}

export interface TicketingProject {
	id: string;
	name: string;
	identifier: string;
}

export interface TicketProviderInfo {
	id: string;
	label: string;
	description: string;
	settings: ProviderSetting[];
	/** Environment variables used as a fallback when a connection has no stored credentials. */
	envVars: string[];
	/** Label of the API key field, or null when the provider needs no secret. */
	secretLabel: string | null;
	/** Environment variable holding the API key when none is stored. */
	secretEnvVar: string | null;
	/** False when the provider has no states that Streamline statuses can map to. */
	supportsStates: boolean;
	/** True when the provider can list its projects for the project target field. */
	supportsProjects: boolean;
	/** True when the provider can read a ticket back, so changes can be pulled. */
	supportsPull: boolean;
}

export interface UserProfile {
	name: string;
	role: ProfileRole;
	roleOther: string | null;
	codingLevel: CodingLevel;
	language: string | null;
	updatedAt: ISODate;
}

export interface UserProfileView {
	profile: UserProfile | null;
	/** How agents should write for this user; null until a profile is set. */
	guidance: string | null;
}

export interface InboxItem {
	kind: 'task' | 'epic';
	key: string;
	title: string;
	/** The epic itself for an epic item. */
	epicKey: string;
	projectKey: string;
	flaggedAt: string;
	/** Sequence number of the latest change; pass it to ack_inbox. */
	seq: number;
	/** The current assignee of a task item. */
	assignee?: string | null;
	ackedBy: { agent: string; ackedAt: string; upToDate: boolean }[];
	changes: Activity[];
}
