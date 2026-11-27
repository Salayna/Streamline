<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { Invoice, Project, ScopeChange } from '#lib/shared/domain/types.ts';
	import { formatDate, formatMoney } from '#lib/shared/lib/format.ts';
	import { runOperation } from '#lib/shared/lib/run-operation.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { DeleteButton } from '#lib/features/delete-entity/index.ts';

	let {
		project,
		invoices,
		scope,
		currency
	}: { project: Project; invoices: Invoice[]; scope: ScopeChange[]; currency: string } = $props();

	let description = $state('');
	let amount = $state('');
	let busy = $state(false);

	async function open(operation: string, input: Record<string, unknown>) {
		busy = true;
		const outcome = await runOperation<Invoice>(operation, input, { refresh: false });
		busy = false;
		if (outcome.ok) await goto(resolve('/invoices/[id]', { id: outcome.result.id }));
	}

	async function publishCalculator() {
		busy = true;
		const outcome = await runOperation<{ id: string }>(
			'publish_quote_calculator',
			{ project: project.id },
			{ refresh: false, success: 'Quote calculator published' }
		);
		busy = false;
		if (outcome.ok) await goto(resolve('/artifacts/[spec]', { spec: outcome.result.id }));
	}

	async function addScope(event: SubmitEvent) {
		event.preventDefault();
		const outcome = await runOperation(
			'add_scope_change',
			{ project: project.id, description, amountCents: Math.round(Number(amount) * 100) },
			{ success: 'Scope change recorded' }
		);
		if (outcome.ok) description = amount = '';
	}
</script>

<div class="space-y-6">
	<div class="flex flex-wrap gap-2">
		<Button
			size="sm"
			disabled={busy}
			onclick={() => open('create_invoice_from_time', { project: project.id })}
		>
			Draft invoice from tracked time
		</Button>
		<Button
			size="sm"
			variant="outline"
			disabled={busy}
			onclick={() => open('create_invoice', { project: project.id, kind: 'quote' })}
		>
			New quote
		</Button>
		<Button size="sm" variant="outline" disabled={busy} onclick={publishCalculator}>
			Publish quote calculator
		</Button>
	</div>

	{#if invoices.length > 0}
		<ul class="divide-y divide-border border-y text-[13px]">
			{#each invoices as invoice (invoice.id)}
				<li>
					<a
						class="flex items-center gap-3 px-2 py-1.5 hover:bg-sunken"
						href={resolve('/invoices/[id]', { id: invoice.id })}
					>
						<span class="w-24 shrink-0 font-mono">{invoice.number}</span>
						<span class="min-w-0 flex-1 truncate text-muted-foreground">
							{invoice.status} · {formatDate(invoice.issueDate)}
						</span>
						<span class="font-mono tabular-nums"
							>{formatMoney(invoice.totalCents, invoice.currency)}</span
						>
					</a>
				</li>
			{/each}
		</ul>
	{/if}

	<div class="space-y-3 border-t pt-5">
		<div>
			<p class="text-sm font-medium">Scope changes</p>
			<p class="text-sm text-muted-foreground">
				Work beyond the original scope and its price. It is added to the next invoice from time.
			</p>
		</div>
		<form class="grid items-end gap-3 sm:grid-cols-[2fr_1fr_auto]" onsubmit={addScope}>
			<Field label="What was added" for="scope-desc">
				<Input id="scope-desc" bind:value={description} required />
			</Field>
			<Field label="Price ({currency})" for="scope-amount">
				<Input id="scope-amount" type="number" step="0.01" bind:value={amount} required />
			</Field>
			<Button
				type="submit"
				size="sm"
				variant="outline"
				disabled={!description.trim() || amount === ''}
			>
				Add
			</Button>
		</form>
		{#if scope.length > 0}
			<ul class="divide-y divide-border border-y text-[13px]">
				{#each scope as change (change.id)}
					<li class="flex items-center gap-3 px-2 py-1.5">
						<span class="min-w-0 flex-1 truncate">{change.description}</span>
						<span class="text-xs text-muted-foreground">
							{change.invoiceId ? 'billed' : 'not billed yet'}
						</span>
						<span class="font-mono tabular-nums">{formatMoney(change.amountCents, currency)}</span>
						{#if !change.invoiceId}
							<DeleteButton
								operation="delete_scope_change"
								input={{ change: change.id }}
								what="this scope change"
								consequence="It will not be billed."
							/>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</div>
