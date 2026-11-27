import { describe, expect, it } from 'vitest';
import { testApp } from '../../testing/app.ts';

function setup() {
	const { app } = testApp();
	app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
	app.epics.create(
		'SHOP',
		{ title: 'Checkout', tasks: [{ title: 'A' }, { title: 'B' }, { title: 'C' }, { title: 'D' }] },
		'test'
	);
	return app;
}

describe('focus', () => {
	it('puts started work first and skips blocked, cancelled and done tasks', () => {
		const app = setup();
		app.tasks.setStage('SHOP-3', { stage: 'dev', status: 'in_progress' }, 'a');
		app.tasks.block('SHOP-1', { waitingOn: 'client' }, 'a');
		app.tasks.cancel('SHOP-4', {}, 'a');

		const focus = app.tasks.focus();
		expect(focus.candidates.map((c) => c.key)).toEqual(['SHOP-3', 'SHOP-2']);
		expect(focus.candidates[0].status).toBe('in_progress');
		expect(focus.activeCount).toBe(1);
	});

	it('leaves projects that are not active out', () => {
		const app = setup();
		app.business.setBusiness('SHOP', { stage: 'lead' });
		expect(app.tasks.focus().candidates).toEqual([]);
	});
});
