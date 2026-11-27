<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { INVOICE_KINDS, type InvoiceKind } from '#lib/shared/domain/constants.ts';
	import type { Client, Invoice, ProjectSummary } from '#lib/shared/domain/types.ts';
	import { formatDate, formatMoney } from '#lib/shared/lib/format.ts';
	import { runOperation } from '#lib/shared/lib/run-operation.ts';
	import { ChoiceSelect } from '#lib/shared/ui/choice-select/index.ts';
	import { EmptyState } from '#lib/shared/ui/empty-state/index.ts';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { PageHeader } from '#lib/shared/ui/page-header/index.ts';
	import { ToneBadge } from '#lib/shared/ui/tone-badge/index.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import type { Tone } from '#lib/shared/config/tokens/index.ts';

	let {
		invoices,
		clients,
		projects
	}: { invoices: Invoice[]; clients: Client[]; projects: ProjectSummary[] } = $props();

	const NONE = '';
	let kind = $state<InvoiceKind>('invoice');
	let projectKey = $state(NONE);
	let clientId = $state(NONE);
	let busy = $state(false);

	const STATUS_TONE: Record<string, Tone> = {
		draft: 'neutral',
		sent: 'status-in-progress',
		accepted: 'success',
		paid: 'success'
	};

	async function create(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		const outcome = await runOperation<Invoice>(
			'create_invoice',
			{
				kind,
				project: projectKey === NONE ? undefined : projectKey,
				client: clientId === NONE ? undefined : clientId
			},
			{ refresh: false }
		);
		busy = false;
		if (outcome.ok) await goto(resolve('/invoices/[id]', { id: outcome.result.id }));
	}
</script>

<div class="mx-auto max-w-4xl space-y-8">
	<PageHeader title="Invoices">
		{#snippet description()}Quotes and invoices. Draft one from a project's tracked time in its
			settings.{/snippet}
	</PageHeader>

	<form class="grid items-end gap-3 sm:grid-cols-[1fr_2fr_2fr_auto]" onsubmit={create}>
		<Field label="Type" for="inv-kind">
			<ChoiceSelect
				id="inv-kind"
				bind:value={kind}
				options={INVOICE_KINDS.map((value) => ({
					value,
					label: value === 'quote' ? 'Quote' : 'Invoice'
				}))}
			/>
		</Field>
		<Field label="Project" for="inv-project">
			<ChoiceSelect
				id="inv-project"
				bind:value={projectKey}
				placeholder="No project"
				options={[
					{ value: NONE, label: 'No project' },
					...projects.map((p) => ({ value: p.key, label: p.name }))
				]}
			/>
		</Field>
		<Field label="Client" for="inv-client" hint="Defaults to the project's client.">
			<ChoiceSelect
				id="inv-client"
				bind:value={clientId}
				placeholder="Project's client"
				options={[
					{ value: NONE, label: "Project's client" },
					...clients.map((c) => ({ value: c.id, label: c.name }))
				]}
			/>
		</Field>
		<Button type="submit" disabled={busy}>New</Button>
	</form>

	{#if invoices.length === 0}
		<EmptyState title="No quotes or invoices yet" description="Create one above." />
	{:else}
		<ul class="divide-y divide-border border-y">
			{#each invoices as invoice (invoice.id)}
				<li>
					<a
						class="flex items-center gap-3 px-2 py-2.5 text-[13px] hover:bg-sunken"
						href={resolve('/invoices/[id]', { id: invoice.id })}
					>
						<span class="w-24 shrink-0 font-mono">{invoice.number}</span>
						<span class="min-w-0 flex-1 truncate">{invoice.clientName ?? 'No client'}</span>
						<span class="hidden shrink-0 text-xs text-muted-foreground sm:block">
							{formatDate(invoice.issueDate)}
						</span>
						<ToneBadge tone={STATUS_TONE[invoice.status]}>{invoice.status}</ToneBadge>
						<span class="w-28 shrink-0 text-right font-mono tabular-nums">
							{formatMoney(invoice.totalCents, invoice.currency)}
						</span>
					</a>
				</li>
			{/each}
		</ul>
	{/if}
</div>
