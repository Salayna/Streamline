import { describe, expect, it } from 'vitest';
import { testApp } from '../../testing/app.ts';

function setup() {
	const { app } = testApp();
	app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
	app.epics.create(
		'SHOP',
		{ title: 'Checkout', tasks: [{ title: 'Cart' }, { title: 'Pay' }] },
		'test'
	);
	const client = app.business.createClient({ name: 'Acme', email: 'a@acme.test', rateCents: 6000 });
	app.business.setBusiness('SHOP', { client: client.id, stage: 'lead' });
	return app;
}

describe('quotes and invoices', () => {
	it('computes totals with tax and numbers documents per kind and year', () => {
		const app = setup();
		const invoice = app.invoices.create({
			project: 'SHOP',
			issueDate: '2026-03-01',
			taxPercent: 20,
			lines: [
				{ description: 'Design', quantity: 1.5, unitCents: 6000 },
				{ description: 'Hosting', quantity: 1, unitCents: 1000 }
			]
		});
		expect(invoice).toMatchObject({
			number: '2026-001',
			clientName: 'Acme',
			subtotalCents: 10_000,
			taxCents: 2000,
			totalCents: 12_000,
			status: 'draft'
		});
		expect(app.invoices.create({ project: 'SHOP', issueDate: '2026-04-01' }).number).toBe(
			'2026-002'
		);
		expect(app.invoices.create({ kind: 'quote', issueDate: '2026-04-02' }).number).toBe(
			'Q-2026-001'
		);
	});

	it('moves the project through the pipeline with quotes', () => {
		const app = setup();
		const quote = app.invoices.create({ kind: 'quote', project: 'SHOP' });
		expect(app.business.business('SHOP').stage).toBe('quoted');
		app.invoices.update(quote.id, { status: 'accepted' });
		expect(app.business.business('SHOP').stage).toBe('active');
		expect(() => app.invoices.update(quote.id, { status: 'paid' })).toThrow(/accepted, not paid/);
	});

	it('bills tracked time and scope changes once', () => {
		const app = setup();
		app.time.log('SHOP-1', { minutes: 90 });
		app.time.log('SHOP-2', { minutes: 30 });
		app.invoices.addScope('SHOP', { description: 'Extra page', amountCents: 25_000 });

		const invoice = app.invoices.createFromTime('SHOP');
		// 2 h at 8 h a day is a quarter of a day, billed as half a day
		expect(invoice.lines).toEqual([
			{ description: 'Work: SHOP-1 Cart, SHOP-2 Pay', quantity: 0.5, unit: 'day', unitCents: 6000 },
			{ description: 'Extra page', quantity: 1, unitCents: 25_000 }
		]);
		expect(invoice.totalCents).toBe(3000 + 25_000);
		expect(() => app.invoices.createFromTime('SHOP')).toThrow(/no unbilled/);

		app.time.log('SHOP-1', { minutes: 60 });
		expect(app.invoices.createFromTime('SHOP').lines).toHaveLength(1);

		app.invoices.delete(invoice.id);
		expect(app.invoices.createFromTime('SHOP').lines.map((l) => l.description)).toEqual([
			'Work: SHOP-1 Cart, SHOP-2 Pay',
			'Extra page'
		]);
	});

	it('rounds the total up to the next half day, once', () => {
		const app = setup();
		app.time.log('SHOP-1', { minutes: 300 });
		app.time.log('SHOP-2', { minutes: 480 });
		const [line] = app.invoices.createFromTime('SHOP').lines;
		expect(line).toMatchObject({ quantity: 2, unit: 'day' });
		const edited = app.invoices.update(app.invoices.list()[0].id, { lines: [line] });
		expect(edited.lines[0].unit).toBe('day');
	});

	it('needs a client with a rate to bill time', () => {
		const { app } = testApp();
		app.projects.create({ key: 'solo', name: 'Solo' }, 'test');
		expect(() => app.invoices.createFromTime('SOLO')).toThrow(/client first/);
	});
});

describe('routing', () => {
	it('reads a fixed path before a parameterised one', async () => {
		const { matchRoute } = await import('../../api/router.ts');
		expect(matchRoute('GET', '/invoices/awaiting')).toMatchObject({
			op: { name: 'list_awaiting' }
		});
		expect(matchRoute('GET', '/invoices/abc')).toMatchObject({ op: { name: 'get_invoice' } });
	});
});
