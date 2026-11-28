import type { AwaitingInvoiceLine, BriefContext, BriefKind } from './types.ts';

export interface ComposedBrief {
	title: string;
	/** The push line. */
	summary: string;
	markdown: string;
}

const minutesText = (minutes: number) =>
	minutes >= 60
		? `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`
		: `${minutes}m`;

const money = (cents: number, currency: string) =>
	`${(cents / 100).toFixed(2).replace('.', ',')} ${currency === 'EUR' ? '€' : currency}`;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const unpaidLine = (i: AwaitingInvoiceLine) =>
	`- ${i.kind === 'quote' ? 'Quote' : 'Invoice'} ${i.number} for ${i.clientName ?? 'no client'}, ${money(i.totalCents, i.currency)}: ${i.kind === 'quote' ? 'not accepted' : 'unpaid'} for ${plural(i.daysOld, 'day')}`;

const section = (title: string, lines: string[]) =>
	lines.length ? [`**${title}**`, ...lines, ''] : [];

/** Short, calm, no guilt: what needs you, what waits, and where to start. */
export function composeMorning(ctx: BriefContext): ComposedBrief {
	const waiting = ctx.waitingOthers.length + ctx.unpaid.length;
	const needs = ctx.needsYou.length;
	const hello = `Good morning${ctx.name ? `, ${ctx.name}` : ''}`;

	const lines = [`${hello}.`, ''];
	lines.push(
		...section(
			`Needs you (${needs})`,
			ctx.needsYou.slice(0, 4).map((w) => `- ${w.key} ${w.title}${w.reason ? `: ${w.reason}` : ''}`)
		)
	);
	lines.push(
		...section('Waiting on others', [
			...ctx.waitingOthers
				.slice(0, 4)
				.map(
					(w) =>
						`- ${w.key} ${w.title} (${w.waitingOn === 'client' ? 'client' : 'someone else'}${w.reason ? `: ${w.reason}` : ''})`
				),
			...ctx.unpaid.slice(0, 3).map(unpaidLine)
		])
	);
	lines.push(
		...section(
			'Planned for today',
			ctx.planned.map((p) => `- ${p.key} ${p.title}${p.clientName ? ` (${p.clientName})` : ''}`)
		)
	);
	if (ctx.focus) {
		lines.push(`**Start with** ${ctx.focus.key} ${ctx.focus.title}.`);
		if (ctx.activeCount > ctx.wipLimit)
			lines.push(
				`${plural(ctx.activeCount, 'task is', 'tasks are')} in progress. Finish one before starting more.`
			);
		lines.push('');
	}
	if (ctx.suggestions.length)
		lines.push(
			`**Time to log:** ${plural(ctx.suggestions.length, 'agent session')}, about ${minutesText(ctx.suggestions.reduce((s, x) => s + x.minutes, 0))}.`,
			''
		);
	if (ctx.clients.names.length > ctx.clients.cap)
		lines.push(
			`You have ${ctx.clients.names.length} active clients; your cap is ${ctx.clients.cap}.`,
			''
		);

	const parts = [
		needs ? `${needs} ${needs === 1 ? 'needs' : 'need'} you` : '',
		waiting ? `${waiting} waiting on others` : '',
		ctx.planned.length ? `${ctx.planned.length} planned` : '',
		ctx.focus ? `start with ${ctx.focus.key}` : ''
	].filter(Boolean);

	return {
		title: hello,
		summary: parts.length ? parts.join(' · ') : 'Nothing needs you today.',
		markdown: lines.join('\n').trim()
	};
}

/** What got done, what to log, and tomorrow. */
export function composeEvening(ctx: BriefContext): ComposedBrief {
	const tracked = ctx.trackedMinutes;
	const lines = ['Wrap up the day.', ''];
	lines.push(
		...section(
			`Finished today (${ctx.finishedToday.length})`,
			ctx.finishedToday.slice(0, 6).map((t) => `- ${t.key} ${t.title}`)
		)
	);
	lines.push(
		tracked > 0
			? `**Time tracked:** ${minutesText(tracked)}.`
			: ctx.suggestions.length === 0
				? '**Time tracked:** nothing today. Log it if you worked.'
				: '**Time tracked:** nothing yet.',
		''
	);
	if (ctx.suggestions.length)
		lines.push(
			...section(
				'Worth logging',
				ctx.suggestions
					.slice(0, 4)
					.map((s) => `- ${s.taskKey} ${s.taskTitle}: about ${minutesText(s.minutes)} (${s.actor})`)
			)
		);
	lines.push(
		...section(
			`Still waiting on you (${ctx.needsYou.length})`,
			ctx.needsYou.slice(0, 3).map((w) => `- ${w.key} ${w.title}`)
		)
	);
	lines.push(
		...section(
			'Tomorrow',
			ctx.planned.map((p) => `- ${p.key} ${p.title}`)
		)
	);
	if (!ctx.planned.length) lines.push('Nothing planned for tomorrow yet.', '');

	const parts = [
		tracked > 0 ? `${minutesText(tracked)} tracked` : 'nothing tracked',
		ctx.finishedToday.length ? `${ctx.finishedToday.length} finished` : '',
		ctx.suggestions.length ? `${ctx.suggestions.length} to log` : '',
		`tomorrow: ${ctx.planned.length} planned`
	].filter(Boolean);

	return {
		title: 'Wrap up the day',
		summary: parts.join(' · '),
		markdown: lines.join('\n').trim()
	};
}

export const compose = (kind: BriefKind, ctx: BriefContext) =>
	kind === 'morning' ? composeMorning(ctx) : composeEvening(ctx);
