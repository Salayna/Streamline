<script lang="ts">
	import PlusIcon from '@lucide/svelte/icons/plus';
	import { resolve } from '$app/paths';
	import type { Client, ProjectBusiness, ProjectSummary } from '#lib/shared/domain/types.ts';
	import { runOperation } from '#lib/shared/lib/run-operation.ts';
	import { PageHeader } from '#lib/shared/ui/page-header/index.ts';
	import { EmptyState } from '#lib/shared/ui/empty-state/index.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { DeleteButton } from '#lib/features/delete-entity/index.ts';

	let {
		clients,
		projects,
		business
	}: { clients: Client[]; projects: ProjectSummary[]; business: ProjectBusiness[] } = $props();

	let name = $state('');
	let email = $state('');
	let rate = $state('');
	let busy = $state(false);

	const projectsOf = (clientId: string) =>
		business
			.filter((b) => b.clientId === clientId)
			.flatMap((b) => projects.filter((p) => p.id === b.projectId));

	const cents = (value: string | number) =>
		String(value).trim() === '' ? null : Math.round(Number(value) * 100);
	const money = (client: Client) =>
		client.rateCents === null
			? 'No rate'
			: `${(client.rateCents / 100).toFixed(2)} ${client.currency}/h`;

	async function add(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		const outcome = await runOperation(
			'create_client',
			{ name, email: email.trim() || null, rateCents: cents(rate) },
			{ success: `Added ${name}` }
		);
		busy = false;
		if (outcome.ok) name = email = rate = '';
	}

	const patch = (client: Client, fields: Record<string, unknown>) =>
		runOperation('update_client', { client: client.id, ...fields }, { success: 'Saved' });
</script>

<div class="mx-auto max-w-4xl space-y-8">
	<PageHeader title="Clients">
		{#snippet description()}Who you work for, at what rate, and which projects are theirs.{/snippet}
	</PageHeader>

	<form
		class="grid items-end gap-3 rounded-lg border bg-card p-5 sm:grid-cols-[2fr_2fr_1fr_auto]"
		onsubmit={add}
	>
		<Field label="Name" for="client-name"
			><Input id="client-name" bind:value={name} required /></Field
		>
		<Field label="Email" for="client-email">
			<Input id="client-email" type="email" bind:value={email} />
		</Field>
		<Field label="Hourly rate" for="client-rate">
			<Input id="client-rate" type="number" min="0" step="0.01" bind:value={rate} />
		</Field>
		<Button type="submit" disabled={busy || !name.trim()}><PlusIcon />Add</Button>
	</form>

	{#if clients.length === 0}
		<EmptyState
			title="No clients yet"
			description="Add one above, then attach projects to it in each project's settings."
		/>
	{:else}
		<ul class="divide-y divide-border rounded-lg border bg-card">
			{#each clients as client (client.id)}
				<li class="grid gap-3 p-4 sm:grid-cols-[2fr_2fr_1fr_auto] sm:items-center">
					<div class="min-w-0">
						<Input
							aria-label="Name"
							value={client.name}
							onchange={(e) => patch(client, { name: e.currentTarget.value })}
						/>
						<p class="mt-1.5 truncate text-xs text-muted-foreground">
							{#each projectsOf(client.id) as project, i (project.id)}
								{#if i > 0},
								{/if}<a
									class="hover:underline"
									href={resolve('/projects/[project]', { project: project.key })}>{project.name}</a
								>
							{:else}No projects yet{/each}
						</p>
					</div>
					<Input
						aria-label="Email"
						type="email"
						placeholder="Email"
						value={client.email ?? ''}
						onchange={(e) => patch(client, { email: e.currentTarget.value.trim() || null })}
					/>
					<Input
						aria-label="Hourly rate"
						type="number"
						min="0"
						step="0.01"
						placeholder={money(client)}
						value={client.rateCents === null ? '' : client.rateCents / 100}
						onchange={(e) => patch(client, { rateCents: cents(e.currentTarget.value) })}
					/>
					<DeleteButton
						operation="delete_client"
						input={{ client: client.id }}
						what="client {client.name}"
						consequence="Its projects stay, without a client."
					/>
				</li>
			{/each}
		</ul>
	{/if}
</div>
