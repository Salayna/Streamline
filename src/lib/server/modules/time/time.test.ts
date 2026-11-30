import { describe, expect, it } from 'vitest';
import { testApp } from '../../testing/app.ts';

function setup() {
	const { app } = testApp();
	app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
	app.epics.create(
		'SHOP',
		{ title: 'Checkout', tasks: [{ title: 'One' }, { title: 'Two' }] },
		'test'
	);
	return app;
}

describe('time tracking', () => {
	it('runs one timer at a time and stops it into minutes', () => {
		const app = setup();
		app.time.start('SHOP-1');
		expect(app.time.running()).toMatchObject({ taskKey: 'SHOP-1', projectKey: 'SHOP' });
		app.time.start('SHOP-2');
		expect(app.time.running()?.taskKey).toBe('SHOP-2');
		expect(app.time.list('SHOP-1')).toHaveLength(1);
		expect(app.time.list('SHOP-1')[0].minutes).toBeGreaterThanOrEqual(1);

		expect(app.time.stop()?.endedAt).not.toBeNull();
		expect(app.time.running()).toBeNull();
		expect(app.time.stop()).toBeNull();
	});

	it('logs and deletes manual time and values it at the client rate against the budget', () => {
		const app = setup();
		const client = app.business.createClient({ name: 'Acme', rateCents: 48_000 });
		app.business.setBusiness('SHOP', { client: client.id, budgetCents: 30_000 });
		app.time.log('SHOP-1', { minutes: 90, note: 'Cart' });
		const extra = app.time.log('SHOP-2', { minutes: 30 });

		expect(app.time.forProject('SHOP')).toMatchObject({
			minutes: 120,
			valueCents: 12_000,
			budgetUsedPercent: 40,
			byTask: [
				{ key: 'SHOP-1', minutes: 90 },
				{ key: 'SHOP-2', minutes: 30 }
			]
		});
		app.time.delete(extra.id);
		expect(app.time.forProject('SHOP').minutes).toBe(90);
		expect(() => app.time.delete(extra.id)).toThrow(/not found/);
	});

	it('leaves value and budget empty without a rate and removes entries with the task', () => {
		const app = setup();
		app.time.log('SHOP-1', { minutes: 15 });
		expect(app.time.forProject('SHOP')).toMatchObject({
			valueCents: null,
			budgetUsedPercent: null
		});
		app.tasks.delete('SHOP-1', 'test');
		expect(app.time.forProject('SHOP').minutes).toBe(0);
	});
});
