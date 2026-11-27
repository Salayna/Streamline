import { describe, expect, it } from 'vitest';
import { testApp } from '../../testing/app.ts';

function setup() {
	const { app } = testApp();
	app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
	app.projects.create({ key: 'blog', name: 'Blog' }, 'test');
	app.epics.create(
		'SHOP',
		{
			title: 'Landing page',
			summary: 'Marketing site',
			tasks: [
				{ title: 'Design', specs: [{ title: 'Layout', content: 'Grid of three' }] },
				{ title: 'Build' }
			],
			specs: [{ title: 'Goals', content: 'More signups' }]
		},
		'test'
	);
	app.epics.approveSpecs('SHOP-E1', 'dashboard');
	return app;
}

describe('epic templates', () => {
	it('saves an epic plan without progress and starts a fresh epic from it', () => {
		const app = setup();
		app.tasks.setStage('SHOP-1', { stage: 'dev', status: 'done' }, 'a');
		expect(app.templates.saveFromEpic('SHOP-E1', { name: 'Landing page' })).toMatchObject({
			name: 'Landing page',
			taskCount: 2,
			specCount: 2
		});

		const epic = app.templates.createEpic('BLOG', 'Landing page', 'Blog landing', 'test');
		expect(epic.title).toBe('Blog landing');
		expect(epic.tasks.map((t) => [t.title, t.stages.dev])).toEqual([
			['Design', 'todo'],
			['Build', 'todo']
		]);
		expect(
			app.specs
				.listForEpic(epic.id, true)
				.map((s) => s.title)
				.sort()
		).toEqual(['Goals', 'Layout']);
	});

	it('replaces a template saved under the same name and deletes it', () => {
		const app = setup();
		app.templates.saveFromEpic('SHOP-E1', { name: 'T' });
		app.tasks.cancel('SHOP-2', {}, 'a');
		expect(app.templates.saveFromEpic('SHOP-E1', { name: 'T' }).taskCount).toBe(1);
		expect(app.templates.list()).toHaveLength(1);
		app.templates.delete('T');
		expect(() => app.templates.createEpic('BLOG', 'T', undefined, 'test')).toThrow(/not found/);
	});
});

describe('estimates and the handover bundle', () => {
	it('compares estimates with tracked time per project', () => {
		const app = setup();
		app.time.log('SHOP-1', { minutes: 90 });
		app.time.log('SHOP-2', { minutes: 40 });
		app.time.setEstimate('SHOP-1', 60);
		expect(app.time.estimate('SHOP-1')).toBe(60);
		expect(app.time.forProject('SHOP')).toMatchObject({
			minutes: 130,
			estimateMinutes: 60,
			trackedOnEstimatedMinutes: 90
		});
		app.time.setEstimate('SHOP-1', null);
		expect(app.time.estimate('SHOP-1')).toBeNull();
	});

	it('writes a markdown handover with tasks and specs', () => {
		const app = setup();
		app.tasks.setStage('SHOP-1', { stage: 'dev', status: 'done' }, 'a');
		app.tasks.setStage('SHOP-1', { stage: 'test', status: 'done' }, 'a');
		app.tasks.setStage('SHOP-1', { stage: 'deploy', status: 'done' }, 'a');
		const bundle = app.business.bundle('SHOP');
		expect(bundle).toContain('# Handover: Shop');
		expect(bundle).toContain('## Landing page');
		expect(bundle).toContain('- [x] Design');
		expect(bundle).toContain('- [ ] Build');
		expect(bundle).toContain('### Goals\n\nMore signups');
	});
});
