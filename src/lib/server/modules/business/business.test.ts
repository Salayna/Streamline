import { describe, expect, it } from 'vitest';
import { testApp } from '../../testing/app.ts';

function setup() {
	const { app } = testApp();
	app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
	app.epics.create(
		'SHOP',
		{ title: 'Checkout', tasks: [{ title: 'Cart' }, { title: 'Pay' }, { title: 'Secret chat' }] },
		'test'
	);
	return app;
}

describe('clients and project business', () => {
	it('creates, edits, attaches and detaches a client', () => {
		const app = setup();
		const client = app.business.createClient({ name: 'Acme', rateCents: 7500 });
		expect(client).toMatchObject({ name: 'Acme', currency: 'EUR', rateCents: 7500 });
		app.business.updateClient(client.id, { email: 'a@acme.test' });
		app.business.setBusiness('SHOP', { client: client.id, budgetCents: 500000, stage: 'quoted' });
		expect(app.business.business('SHOP')).toMatchObject({
			clientId: client.id,
			budgetCents: 500000,
			stage: 'quoted'
		});
		app.business.deleteClient(client.id);
		expect(app.business.business('SHOP').clientId).toBeNull();
		expect(() => app.business.setBusiness('SHOP', { client: 'nope' })).toThrow(/not found/);
	});

	it('shares a read-only status page that shows no internal details', () => {
		const app = setup();
		expect(app.business.business('SHOP').shareToken).toBeNull();
		const { shareToken } = app.business.share('SHOP', true);
		expect(shareToken).toMatch(/^[\w-]{24}$/);
		expect(app.business.share('SHOP', true).shareToken).toBe(shareToken);
		expect(app.business.share('SHOP', true, true).shareToken).not.toBe(shareToken);

		app.tasks.setStage('SHOP-1', { stage: 'dev', status: 'done' }, 'a');
		app.tasks.block('SHOP-2', { reason: 'Need the Stripe account', waitingOn: 'client' }, 'a');
		app.tasks.block('SHOP-3', { reason: 'my private note', waitingOn: 'you' }, 'a');

		const view = app.business.shareView(app.business.business('SHOP').shareToken!);
		expect(view.projectName).toBe('Shop');
		expect(view.waitingOnClient).toMatchObject([
			{ title: 'Pay', reason: 'Need the Stripe account' }
		]);
		expect(JSON.stringify(view)).not.toContain('my private note');
		expect(JSON.stringify(view)).not.toContain('Secret chat is waiting');

		app.business.share('SHOP', false);
		expect(() => app.business.shareView(shareToken!)).toThrow(/not found/);
	});

	it('writes a paste-ready digest', () => {
		const app = setup();
		app.tasks.block('SHOP-2', { reason: 'Need the Stripe account', waitingOn: 'client' }, 'a');
		const digest = app.business.digest('SHOP');
		expect(digest.source).toBe('auto');
		expect(digest.markdown).toContain('# Shop: progress update');
		expect(digest.markdown).toContain('## What I need from you\n- Pay: Need the Stripe account');
	});

	it('prefers the update an agent drafted', () => {
		const app = setup();
		app.business.saveDigest('SHOP', { markdown: 'Hi! The cart shipped.' }, 'claude-code');
		expect(app.business.digest('SHOP')).toMatchObject({
			source: 'agent',
			draftedBy: 'claude-code',
			markdown: 'Hi! The cart shipped.'
		});
	});
});
