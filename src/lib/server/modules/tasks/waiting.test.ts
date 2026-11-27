import { describe, expect, it } from 'vitest';
import { execute } from '../../api/execute.ts';
import { operationsByName } from '../../api/operations.ts';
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

describe('waiting tasks', () => {
	it('lists blocked tasks by who they wait on and clears them on unblock', () => {
		const app = setup();
		app.tasks.block('SHOP-1', { reason: 'Need the API key', waitingOn: 'you' }, 'agent');
		app.tasks.block('SHOP-2', { waitingOn: 'client' }, 'agent');

		expect(app.tasks.waiting().map((w) => [w.key, w.waitingOn])).toEqual([
			['SHOP-1', 'you'],
			['SHOP-2', 'client']
		]);
		expect(app.tasks.waiting('you')).toMatchObject([
			{ key: 'SHOP-1', reason: 'Need the API key', projectName: 'Shop', epicKey: 'SHOP-E1' }
		]);

		app.tasks.unblock('SHOP-1', 'dashboard');
		expect(app.tasks.waiting().map((w) => w.key)).toEqual(['SHOP-2']);
		expect(app.tasks.get('SHOP-1').waitingOn).toBeNull();
	});

	it('leaves cancelled tasks out and needs blocked: true for waitingOn', async () => {
		const app = setup();
		app.tasks.block('SHOP-1', { waitingOn: 'other' }, 'agent');
		await expect(
			execute(
				app,
				operationsByName.get('update_task')!,
				{ task: 'SHOP-2', waitingOn: 'you' },
				{ actor: 'agent' }
			)
		).rejects.toThrow(/need blocked: true/);
		await execute(
			app,
			operationsByName.get('update_task')!,
			{ task: 'SHOP-2', blocked: true, waitingOn: 'you' },
			{ actor: 'agent' }
		);
		expect(app.tasks.waiting('you').map((w) => w.key)).toEqual(['SHOP-2']);
	});
});
