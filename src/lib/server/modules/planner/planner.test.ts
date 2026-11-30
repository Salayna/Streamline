import { describe, expect, it } from 'vitest';
import { testApp } from '../../testing/app.ts';
import { weekStart } from './service.ts';

function setup() {
	const { app } = testApp();
	app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
	app.epics.create(
		'SHOP',
		{ title: 'Checkout', summary: 'Pay flow', tasks: [{ title: 'Cart' }, { title: 'Pay' }] },
		'test'
	);
	return app;
}

const activity = (app: ReturnType<typeof setup>, taskKey: string, at: string, session = 's1') => {
	const task = app.tasks.get(taskKey);
	const epic = app.epics.get(task.epicId);
	app.db
		.prepare(
			`INSERT INTO activity (id, seq, project_id, epic_id, task_id, actor, action, message, data, created_at, session_id)
			 VALUES (:id, (SELECT COALESCE(MAX(seq), 0) + 1 FROM activity), :projectId, :epicId, :taskId, 'claude-code',
			 'task.stage_changed', 'x', '{}', :at, :session)`
		)
		.run({
			id: `${taskKey}-${at}`,
			projectId: epic.projectId,
			epicId: epic.id,
			taskId: task.id,
			at,
			session
		});
};

describe('time suggestions', () => {
	it('suggests the span of agent work and stops once logged or dismissed', () => {
		const app = setup();
		const now = Date.now();
		const iso = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString();
		activity(app, 'SHOP-1', iso(50));
		activity(app, 'SHOP-1', iso(20));
		activity(app, 'SHOP-2', iso(10));

		const suggestions = app.time.suggestions();
		expect(suggestions.map((s) => [s.taskKey, s.minutes])).toEqual([
			['SHOP-2', 5],
			['SHOP-1', 30]
		]);

		const entry = app.time.logSuggestion('s1', 'SHOP-1');
		expect(entry).toMatchObject({ minutes: 30, note: 'Agent claude-code' });
		app.time.dismissSuggestion('s1', 'SHOP-2');
		expect(app.time.suggestions()).toEqual([]);
		expect(() => app.time.logSuggestion('s1', 'SHOP-1')).toThrow(/not found/);
	});
});

describe('planning', () => {
	it('starts weeks on Monday', () => {
		expect(weekStart('2026-11-27')).toBe('2026-11-23');
		expect(weekStart('2026-11-29')).toBe('2026-11-23');
		expect(weekStart('2026-11-23')).toBe('2026-11-23');
	});

	it('plans tasks into days and counts active clients against the cap', () => {
		const app = setup();
		const acme = app.business.createClient({ name: 'Acme' });
		app.business.setBusiness('SHOP', { client: acme.id, stage: 'active' });
		app.planner.plan('SHOP-1', { day: '2026-11-25' });
		app.planner.plan('SHOP-2', { day: '2026-11-25' });
		app.planner.plan('SHOP-2', { day: null });
		app.time.log('SHOP-1', { minutes: 30 });

		const week = app.planner.week('2026-11-27');
		expect(week.days.map((d) => d.day)[0]).toBe('2026-11-23');
		expect(week.days[2].planned).toMatchObject([{ key: 'SHOP-1', clientName: 'Acme' }]);
		expect(week.activeClients).toEqual({ names: ['Acme'], cap: 3 });

		expect(app.planner.setCap(1)).toBe(1);
		expect(app.planner.week('2026-11-27').activeClients.cap).toBe(1);
		expect(() => app.planner.setCap(0)).toThrow(/1 to 20/);
	});
});

describe('quoting from an epic and waiting payments', () => {
	it('quotes an epic at its estimates and lists the scope', () => {
		const app = setup();
		const acme = app.business.createClient({ name: 'Acme', rateCents: 8000 });
		app.business.setBusiness('SHOP', { client: acme.id });
		app.time.setEstimate('SHOP-1', 120);
		app.specs.createForEpic('SHOP-E1', { title: 'Payment flow', content: 'x' }, 'test');

		const quote = app.invoices.createQuoteFromEpic('SHOP-E1');
		expect(quote.kind).toBe('quote');
		expect(quote.lines).toEqual([
			{ description: 'Work: Cart, Pay', quantity: 0.5, unit: 'day', unitCents: 8000 }
		]);
		expect(quote.totalCents).toBe(4000);
		expect(quote.notes).toContain('Scope: Checkout');
		expect(quote.notes).toContain('- Payment flow');
	});

	it('lists sent invoices and quotes until they are paid or accepted', () => {
		const app = setup();
		const a = app.invoices.create({ project: 'SHOP', issueDate: '2026-01-02' });
		const b = app.invoices.create({ kind: 'quote', issueDate: '2026-01-01' });
		expect(app.invoices.awaiting()).toEqual([]);
		app.invoices.update(a.id, { status: 'sent' });
		app.invoices.update(b.id, { status: 'sent' });
		expect(app.invoices.awaiting().map((i) => i.number)).toEqual(['Q-2026-001', '2026-001']);
		app.invoices.update(a.id, { status: 'paid' });
		expect(app.invoices.awaiting().map((i) => i.number)).toEqual(['Q-2026-001']);
	});

	it('publishes a quote calculator artifact that the status page carries', () => {
		const app = setup();
		const acme = app.business.createClient({ name: 'Acme', rateCents: 6000 });
		app.business.setBusiness('SHOP', { client: acme.id });
		app.time.setEstimate('SHOP-1', 60);

		const spec = app.invoices.publishCalculator('SHOP', 'test');
		expect(spec).toMatchObject({ kind: 'artifact', title: 'Quote calculator' });
		expect(spec.content).toContain('Checkout');
		expect(spec.content).toContain('"cents":3000');

		// 10 h is 1.25 days, billed as 1.5
		app.time.setEstimate('SHOP-1', 600);
		const again = app.invoices.publishCalculator('SHOP', 'test');
		expect(again.id).toBe(spec.id);
		expect(again.content).toContain('"cents":9000');

		const { shareToken } = app.business.share('SHOP', true);
		expect(app.business.shareView(shareToken!).calculatorHtml).toContain('Checkout');
	});
});
