import {
	chatRecordSchema,
	chatReplySchema,
	chatSaySchema,
	type ChatRecordInput,
	type ChatReplyInput,
	type ChatSayInput
} from '#lib/shared/domain/schemas.ts';
import type {
	AppNotification,
	ChatAction,
	ChatLink,
	ChatMessage,
	ChatThread,
	DailyBrief
} from '#lib/shared/domain/types.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import { DomainError, NotFoundError } from '../../core/errors.ts';
import { newId, now } from '../../core/ids.ts';
import type { DailyBriefService } from '../daily-brief/service.ts';
import type { InvoiceService } from '../invoices/service.ts';
import type { PlannerService } from '../planner/service.ts';
import type { TaskService } from '../tasks/service.ts';
import type { TimeService } from '../time/service.ts';
import { parseIntent, type Intent } from './intents.ts';

const CURSOR_KEY = 'assistant_focus_cursor';
const WIP_LIMIT = 3;

export const SUGGESTIONS = [
	'What should I do now?',
	"What's waiting on me?",
	"Today's brief",
	'This week'
];

interface Reply {
	text: string;
	kind?: ChatMessage['kind'];
	actions?: ChatAction[];
	links?: ChatLink[];
	/** Nothing understood it: leave it for an agent. */
	unhandled?: boolean;
}

const taskLink = (key: string, label = 'Open'): ChatLink => ({
	label,
	path: `/task/${key}`
});

const minutesText = (minutes: number) =>
	minutes >= 60
		? `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`
		: `${minutes}m`;

const money = (cents: number, currency: string) =>
	`${(cents / 100).toFixed(2).replace('.', ',')} ${currency === 'EUR' ? '€' : currency}`;

/**
 * The conversation with Streamline. A built-in assistant answers what it understands (see
 * intents.ts); the rest waits for an agent, which answers over MCP. Briefs and notifications also
 * land here, so the thread is the history of everything Streamline told you.
 */
export class AssistantService {
	constructor(
		private readonly deps: ServiceDeps,
		private readonly tasks: TaskService,
		private readonly time: TimeService,
		private readonly invoices: InvoiceService,
		private readonly planner: PlannerService,
		private readonly dailyBrief: DailyBriefService
	) {}

	thread(limit = 60): ChatThread {
		return {
			messages: this.deps.repos.assistant.recent(Math.min(limit, 200)),
			suggestions: SUGGESTIONS
		};
	}

	#message(
		role: ChatMessage['role'],
		kind: ChatMessage['kind'],
		text: string,
		extra: { actions?: ChatAction[]; links?: ChatLink[] } = {},
		handled = true
	): ChatMessage {
		const message: ChatMessage = {
			id: newId(),
			role,
			kind,
			text,
			actions: extra.actions ?? [],
			links: extra.links ?? [],
			createdAt: now()
		};
		this.deps.repos.assistant.insert(message, handled);
		return message;
	}

	/** The user says something; returns their message and the assistant's reply. */
	say(input: ChatSayInput): ChatMessage[] {
		const { text } = chatSaySchema.parse(input);
		const intent = parseIntent(text);
		let reply: Reply;
		try {
			reply = this.#answer(intent);
		} catch (error) {
			reply = {
				text: error instanceof DomainError ? error.message : 'Something went wrong on my side.'
			};
		}
		const user = this.#message('user', 'text', text, {}, !reply.unhandled);
		const assistant = this.#message('assistant', reply.kind ?? 'text', reply.text, {
			actions: reply.actions,
			links: reply.links
		});
		return [user, assistant];
	}

	#answer(intent: Intent): Reply {
		const name = this.deps.repos.profile.get()?.name;
		switch (intent.type) {
			case 'greet':
				return {
					text: `Hi${name ? `, ${name}` : ''}. I can tell you what to do next, what is waiting on you, start or stop your timer, log time and read your brief. What do you need?`,
					actions: SUGGESTIONS.map((s) => ({ label: s, say: s }))
				};
			case 'now':
			case 'next':
				return this.#focus(intent.type === 'next');
			case 'brief':
				return {
					kind: 'brief',
					text: this.dailyBrief.preview(intent.kind).markdown,
					actions: [{ label: 'What should I do now?', say: 'What should I do now?' }]
				};
			case 'needs':
				return this.#needs();
			case 'waiting':
				return this.#waiting();
			case 'unpaid':
				return this.#unpaid();
			case 'start':
				return this.#start(intent.key);
			case 'stop': {
				const entry = this.time.stop();
				return entry
					? { text: `Stopped. ${minutesText(entry.minutes ?? 0)} tracked.` }
					: { text: 'No timer is running.' };
			}
			case 'log': {
				if (intent.minutes < 1 || intent.minutes > 1440)
					return { text: 'Give me a time between 1 minute and 24 hours.' };
				const task = this.tasks.get(intent.key);
				this.time.log(task.id, { minutes: intent.minutes, note: '' });
				return {
					text: `Logged ${minutesText(intent.minutes)} on ${task.key} ${task.title}.`,
					links: [taskLink(task.key)]
				};
			}
			case 'accept':
				return this.#accept(intent.key);
			case 'logthis':
				return this.#logThis();
			case 'week':
				return this.#week();
			case 'unknown':
				return {
					unhandled: true,
					kind: 'pending',
					text: "I can't do that one myself yet. I've left it for your agent; it will answer here when it runs."
				};
		}
	}

	#cursor(): number {
		return Number(this.deps.repos.planner.setting(CURSOR_KEY) ?? 0) || 0;
	}

	#focus(advance: boolean): Reply {
		const { planner } = this.deps.repos;
		const focus = this.tasks.focus();
		if (focus.candidates.length === 0)
			return { text: 'Nothing is ready to start. Add a task or unblock one.' };
		const cursor = advance ? this.#cursor() + 1 : 0;
		planner.setSetting(CURSOR_KEY, String(cursor));
		const item = focus.candidates[cursor % focus.candidates.length];
		const lines = [
			`Start with ${item.key}: ${item.title}`,
			`${item.projectName}, ${item.status === 'in_progress' ? 'already started' : 'next in line'}.`
		];
		if (focus.activeCount > WIP_LIMIT)
			lines.push(`${focus.activeCount} tasks are in progress. Finish one before starting more.`);
		return {
			text: lines.join('\n'),
			actions: [
				{ label: 'Start timer', say: `start ${item.key}` },
				...(focus.candidates.length > 1 ? [{ label: 'Not this one', say: 'next' }] : [])
			],
			links: [taskLink(item.key)]
		};
	}

	#needs(): Reply {
		const items = this.tasks.waiting('you');
		if (items.length === 0)
			return {
				text: 'Nothing is waiting on you.',
				actions: [{ label: 'What should I do now?', say: 'What should I do now?' }]
			};
		return {
			text: [
				`${items.length} ${items.length === 1 ? 'thing needs' : 'things need'} you:`,
				...items.slice(0, 6).map((w) => `${w.key} ${w.title}${w.reason ? `: ${w.reason}` : ''}`)
			].join('\n'),
			links: items.slice(0, 4).map((w) => taskLink(w.key, w.key))
		};
	}

	#waiting(): Reply {
		const items = this.tasks.waiting().filter((w) => w.waitingOn !== 'you');
		const unpaid = this.invoices.awaiting();
		if (items.length === 0 && unpaid.length === 0)
			return { text: 'Nobody is keeping you waiting.' };
		return {
			text: [
				...items
					.slice(0, 5)
					.map(
						(w) =>
							`${w.key} ${w.title} (${w.waitingOn === 'client' ? 'client' : 'someone else'}${w.reason ? `: ${w.reason}` : ''})`
					),
				...unpaid
					.slice(0, 3)
					.map(
						(i) =>
							`${i.kind === 'quote' ? 'Quote' : 'Invoice'} ${i.number} for ${i.clientName ?? 'no client'}, ${money(i.totalCents, i.currency)}`
					)
			].join('\n'),
			links: items.slice(0, 4).map((w) => taskLink(w.key, w.key))
		};
	}

	#unpaid(): Reply {
		const unpaid = this.invoices.awaiting();
		if (unpaid.length === 0) return { text: 'No sent invoice or quote is waiting on a client.' };
		return {
			text: unpaid
				.map(
					(i) =>
						`${i.kind === 'quote' ? 'Quote' : 'Invoice'} ${i.number} for ${i.clientName ?? 'no client'}: ${money(i.totalCents, i.currency)}, ${i.kind === 'quote' ? 'not accepted' : 'unpaid'}`
				)
				.join('\n')
		};
	}

	#start(key: string | null): Reply {
		const target = key ?? this.tasks.focus().candidates[0]?.key;
		if (!target) return { text: 'Nothing is ready to start.' };
		const task = this.tasks.get(target);
		this.time.start(task.id);
		return {
			text: `Timer started on ${task.key}: ${task.title}.`,
			actions: [{ label: 'Stop timer', say: 'stop' }],
			links: [taskLink(task.key)]
		};
	}

	#accept(key: string): Reply {
		const suggestion = this.time.suggestions().find((s) => s.taskKey === key);
		if (!suggestion) return { text: `Nothing to log for ${key}.` };
		this.time.logSuggestion(suggestion.sessionId, suggestion.taskKey);
		return {
			text: `Logged about ${minutesText(suggestion.minutes)} on ${suggestion.taskKey} ${suggestion.taskTitle}.`,
			links: [taskLink(key)]
		};
	}

	#logThis(): Reply {
		const suggestions = this.time.suggestions();
		if (suggestions.length === 0) return { text: 'Nothing to log right now.' };
		return {
			text: [
				'Agent work you have not logged:',
				...suggestions
					.slice(0, 5)
					.map((s) => `${s.taskKey} ${s.taskTitle}: about ${minutesText(s.minutes)} (${s.actor})`)
			].join('\n'),
			actions: suggestions.slice(0, 4).map((s) => ({
				label: `Log ${minutesText(s.minutes)} on ${s.taskKey}`,
				say: `accept ${s.taskKey}`
			}))
		};
	}

	#week(): Reply {
		const week = this.planner.week();
		const today = new Date().toISOString().slice(0, 10);
		const lines = week.days.flatMap((d) =>
			d.planned.length
				? [
						`${d.day === today ? 'Today' : d.day}:`,
						...d.planned.map(
							(p) => `  ${p.key} ${p.title}${p.clientName ? ` (${p.clientName})` : ''}`
						)
					]
				: []
		);
		const tracked = week.days.reduce((sum, d) => sum + d.trackedMinutes, 0);
		return {
			text: [
				lines.length ? lines.join('\n') : 'Nothing is planned this week.',
				`Tracked this week: ${minutesText(tracked)}.`,
				`Clients you juggle: ${week.activeClients.names.length} of ${week.activeClients.cap}.`
			].join('\n')
		};
	}

	/** Keeps an exchange answered on the user's device in the one conversation history. */
	record(input: ChatRecordInput): ChatMessage[] {
		const { said, reply } = chatRecordSchema.parse(input);
		return [this.#message('user', 'text', said), this.#message('assistant', 'text', reply)];
	}

	/** What Streamline noticed on its own; shown as the assistant speaking first. */
	postNotice(n: AppNotification) {
		if (n.kind === 'brief' || n.kind === 'test') return;
		this.#message('assistant', 'notice', `${n.title}\n${n.body}`, {
			links: n.url !== '/' ? [{ label: 'Open', path: n.url }] : [],
			actions:
				n.kind === 'time_to_log' ? [{ label: 'Show what to log', say: 'What should I log?' }] : []
		});
	}

	postBrief(brief: DailyBrief) {
		this.#message('assistant', 'brief', brief.markdown, {
			actions: [{ label: 'What should I do now?', say: 'What should I do now?' }]
		});
	}

	/** User messages that nothing could answer, for an agent to read. */
	pending(): { id: string; text: string; createdAt: string }[] {
		return this.deps.repos.assistant
			.unhandled()
			.map((m) => ({ id: m.id, text: m.text, createdAt: m.createdAt }));
	}

	/** An agent answers a message that was left for it. */
	reply(input: ChatReplyInput): ChatMessage {
		const { to, text } = chatReplySchema.parse(input);
		const message = this.deps.repos.assistant.find(to);
		if (!message || message.role !== 'user') throw new NotFoundError('Message', to);
		this.deps.repos.assistant.markHandled(to);
		return this.#message('assistant', 'text', text);
	}

	clear() {
		this.deps.repos.assistant.clear();
	}
}
