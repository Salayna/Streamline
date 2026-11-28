<script lang="ts">
	import CopyIcon from '@lucide/svelte/icons/copy';
	import { page } from '$app/state';
	import type { Hook } from '#lib/shared/domain/types.ts';
	import { relativeTime } from '#lib/shared/lib/format.ts';
	import { runOperation } from '#lib/shared/lib/run-operation.ts';
	import { Section } from '#lib/shared/ui/section/index.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Switch } from '#lib/shared/ui/primitives/switch/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { DeleteButton } from '#lib/features/delete-entity/index.ts';
	import { toast } from 'svelte-sonner';

	let { hooks }: { hooks: Hook[] } = $props();

	let name = $state('');
	let titleTemplate = $state('');
	let bodyTemplate = $state('');
	let urlTemplate = $state('');
	let signingSecret = $state('');
	let busy = $state(false);

	const urlOf = (hook: Hook) => `${page.url.origin}/hooks/${hook.token}`;

	async function create(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		const outcome = await runOperation(
			'create_hook',
			{
				name,
				titleTemplate,
				bodyTemplate,
				urlTemplate,
				signingSecret: signingSecret.trim() || null
			},
			{ success: `Created ${name}` }
		);
		busy = false;
		if (outcome.ok) name = titleTemplate = bodyTemplate = urlTemplate = signingSecret = '';
	}

	async function copy(text: string) {
		try {
			await navigator.clipboard.writeText(text);
			toast.success('Copied');
		} catch {
			toast.error('Copy is blocked by the browser');
		}
	}
</script>

<div class="max-w-3xl space-y-10">
	<p class="text-sm text-muted-foreground">
		A webhook turns any service's POST into a notification on your phone. Give it a name, copy its
		secret URL into the service (GitHub, Stripe, a CI job, an uptime monitor), and send JSON.
	</p>

	<Section title="Your webhooks" count={hooks.length}>
		{#if hooks.length === 0}
			<p class="text-sm text-muted-foreground">None yet. Create one below.</p>
		{:else}
			<ul class="divide-y rounded-xl border bg-card">
				{#each hooks as hook (hook.id)}
					<li class="space-y-3 p-5">
						<div class="flex items-center justify-between gap-3">
							<div class="min-w-0">
								<p class="truncate text-sm font-medium">{hook.name}</p>
								<p class="text-xs text-muted-foreground">
									{hook.receivedCount} received{hook.lastReceivedAt
										? `, last ${relativeTime(hook.lastReceivedAt)}`
										: ''}{hook.signed ? ' · signed' : ''}
								</p>
							</div>
							<Switch
								checked={hook.enabled}
								onCheckedChange={(on) =>
									runOperation('update_hook', { hook: hook.id, enabled: on })}
							/>
						</div>
						<div class="flex flex-wrap items-center gap-2">
							<code class="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1.5 text-xs">
								{urlOf(hook)}
							</code>
							<Button variant="outline" size="sm" onclick={() => copy(urlOf(hook))}>
								<CopyIcon />Copy URL
							</Button>
						</div>
						<div class="flex flex-wrap gap-2">
							<Button
								variant="outline"
								size="sm"
								onclick={() =>
									runOperation('test_hook', { hook: hook.id }, { success: 'Test sent' })}
							>
								Send a test
							</Button>
							<Button
								variant="ghost"
								size="sm"
								onclick={() =>
									runOperation('rotate_hook', { hook: hook.id }, { success: 'New URL created' })}
							>
								New URL
							</Button>
							<DeleteButton
								operation="delete_hook"
								input={{ hook: hook.id }}
								what="webhook {hook.name}"
								consequence="Its URL stops working."
							/>
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	</Section>

	<Section title="New webhook">
		<form class="space-y-4 rounded-xl border bg-card p-5" onsubmit={create}>
			<Field
				label="Name"
				for="hook-name"
				hint="Shown as the notification title unless you set one below."
			>
				<Input id="hook-name" bind:value={name} maxlength={100} required />
			</Field>
			<div class="grid gap-3 sm:grid-cols-2">
				<Field
					label="Title"
					for="hook-title"
					hint="Optional, e.g. {'{{repository.full_name}}: {{action}}'}"
				>
					<Input id="hook-title" bind:value={titleTemplate} maxlength={300} />
				</Field>
				<Field label="Message" for="hook-body" hint="Optional, e.g. {'{{pull_request.title}}'}">
					<Input id="hook-body" bind:value={bodyTemplate} maxlength={1000} />
				</Field>
			</div>
			<div class="grid gap-3 sm:grid-cols-2">
				<Field
					label="Opens in the app"
					for="hook-url"
					hint="An app path such as /task/SHOP-1. Default: Home."
				>
					<Input id="hook-url" bind:value={urlTemplate} maxlength={300} />
				</Field>
				<Field
					label="Signing secret"
					for="hook-secret"
					hint="Optional. Posts must carry an HMAC-SHA256 signature."
				>
					<Input id="hook-secret" type="password" bind:value={signingSecret} maxlength={200} />
				</Field>
			</div>
			<p class="text-xs text-muted-foreground">
				Without a title or message, the notification uses the name and the first text field it finds
				(message, text, summary, title…). Send JSON with a JSON content type.
			</p>
			<Button type="submit" size="sm" disabled={busy || !name.trim()}>Create webhook</Button>
		</form>
	</Section>
</div>
