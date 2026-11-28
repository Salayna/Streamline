import type {
	BriefKind,
	FocusItem,
	PlannedTask,
	TimeSuggestion,
	WaitingItem
} from '#lib/shared/domain/types.ts';

export type { BriefKind };

export interface AwaitingInvoiceLine {
	number: string;
	kind: 'invoice' | 'quote';
	clientName: string | null;
	totalCents: number;
	currency: string;
	daysOld: number;
}

/** Everything a brief is built from; an agent gets the same data from get_brief_context. */
export interface BriefContext {
	kind: BriefKind;
	/** YYYY-MM-DD in the user's time zone. */
	day: string;
	name: string | null;
	needsYou: WaitingItem[];
	waitingOthers: WaitingItem[];
	unpaid: AwaitingInvoiceLine[];
	/** Planned for today in the morning, for tomorrow in the evening. */
	planned: PlannedTask[];
	focus: FocusItem | null;
	activeCount: number;
	wipLimit: number;
	suggestions: TimeSuggestion[];
	trackedMinutes: number;
	finishedToday: { key: string; title: string }[];
	clients: { names: string[]; cap: number };
}
