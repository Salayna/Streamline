import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { testApp } from '../../testing/app.ts';
import { defaultBody, lookup, render } from './template.ts';

describe('templates', () => {
	const payload = {
		action: 'opened',
		repository: { full_name: 'a/b' },
		items: [{ name: 'x' }],
		n: 3
	};

	it('reads nested fields and array positions, and blanks what is missing', () => {
		expect(lookup(payload, 'repository.full_name')).toBe('a/b');
		expect(
			render('{{repository.full_name}}: {{action}} #{{n}} {{items.0.name}}{{nope.deep}}', payload)
		).toBe('a/b: opened #3 x');
	});

	it('picks an obvious text field, else shows the JSON', () => {
		expect(defaultBody({ text: 'Build failed' })).toBe('Build failed');
		expect(defaultBody('plain')).toBe('plain');
		expect(defaultBody({ a: 1 })).toBe('{"a":1}');
	});
});

describe('inbound hooks', () => {
	function setup() {
		const { app } = testApp();
		const hook = app.hooks.create({
			name: 'GitHub',
			titleTemplate: '{{repository.full_name}}: {{action}}',
			bodyTemplate: '{{pull_request.title}}',
			urlTemplate: '/'
		});
		return { app, hook };
	}

	it('turns a posted payload into a notification', async () => {
		const { app, hook } = setup();
		const body = JSON.stringify({
			action: 'opened',
			repository: { full_name: 'a/b' },
			pull_request: { title: 'Fix cart' }
		});
		await expect(app.hooks.receive(hook.token, body, {})).resolves.toEqual({
			ok: true,
			duplicate: false
		});
		expect(app.notifications.list()[0]).toMatchObject({
			kind: 'webhook',
			title: 'a/b: opened',
			body: 'Fix cart'
		});
		expect(app.hooks.list()[0]).toMatchObject({ receivedCount: 1 });
	});

	it('uses the hook name and the text field by default, and accepts plain text', async () => {
		const { app } = testApp();
		const hook = app.hooks.create({ name: 'Uptime' });
		await app.hooks.receive(hook.token, JSON.stringify({ message: 'api is down' }), {});
		await app.hooks.receive(hook.token, 'disk is full', {});
		expect(app.notifications.list().map((n) => [n.title, n.body])).toEqual([
			['Uptime', 'disk is full'],
			['Uptime', 'api is down']
		]);
	});

	it('falls back to the name when a title template finds nothing', async () => {
		const { app } = testApp();
		const hook = app.hooks.create({ name: 'CI', titleTemplate: '{{repo}}: {{status}}' });
		await app.hooks.receive(hook.token, JSON.stringify({ message: 'x' }), {});
		expect(app.notifications.list()[0].title).toBe('CI');
	});

	it('only opens an app path from the url template', async () => {
		const { app } = testApp();
		const hook = app.hooks.create({ name: 'CI', urlTemplate: '{{link}}' });
		await app.hooks.receive(hook.token, JSON.stringify({ link: '/task/SHOP-1' }), {});
		await app.hooks.receive(hook.token, JSON.stringify({ link: 'https://evil.test' }), {});
		await app.hooks.receive(hook.token, JSON.stringify({ link: '//evil.test' }), {});
		expect(app.notifications.list().map((n) => n.url)).toEqual(['/', '/', '/task/SHOP-1']);
	});

	it('treats unknown, rotated and disabled hooks as not found', async () => {
		const { app, hook } = setup();
		await expect(app.hooks.receive('nope', '{}', {})).rejects.toThrow(/not found/);
		const rotated = app.hooks.rotate(hook.id);
		await expect(app.hooks.receive(hook.token, '{}', {})).rejects.toThrow(/not found/);
		app.hooks.update(hook.id, { enabled: false });
		await expect(app.hooks.receive(rotated.token, '{}', {})).rejects.toThrow(/not found/);
	});

	it('checks an HMAC signature when the hook has a secret', async () => {
		const { app } = testApp();
		const hook = app.hooks.create({ name: 'Stripe', signingSecret: 's3cret' });
		const body = JSON.stringify({ message: 'paid' });
		const sig = createHmac('sha256', 's3cret').update(body).digest('hex');
		await expect(app.hooks.receive(hook.token, body, {})).rejects.toThrow(/signature/);
		await expect(
			app.hooks.receive(hook.token, body, { 'x-hub-signature-256': 'sha256=' + '0'.repeat(64) })
		).rejects.toThrow(/signature/);
		await expect(
			app.hooks.receive(hook.token, body, { 'x-hub-signature-256': `sha256=${sig}` })
		).resolves.toMatchObject({ ok: true });
		expect(app.hooks.list()[0].signed).toBe(true);
	});

	it('ignores a repeated delivery id and limits a flood', async () => {
		const { app, hook } = setup();
		const headers = { 'x-github-delivery': 'abc' };
		await app.hooks.receive(hook.token, '{}', headers);
		await expect(app.hooks.receive(hook.token, '{}', headers)).resolves.toEqual({
			ok: true,
			duplicate: true
		});
		for (let i = 0; i < 28; i++) await app.hooks.receive(hook.token, '{}', {});
		await expect(app.hooks.receive(hook.token, '{}', {})).rejects.toThrow(/Too many/);
	});

	it('rejects a huge body and runs a test delivery', async () => {
		const { app, hook } = setup();
		await expect(app.hooks.receive(hook.token, 'x'.repeat(70_000), {})).rejects.toThrow(
			/too large/
		);
		await app.hooks.test(hook.id, { message: 'hello' });
		expect(app.notifications.list()[0].body).toBe('hello');
	});
});
