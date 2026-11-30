<script lang="ts">
	import PlusIcon from '@lucide/svelte/icons/plus';
	import PrinterIcon from '@lucide/svelte/icons/printer';
	import XIcon from '@lucide/svelte/icons/x';
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import type { Invoice, InvoiceLine } from '#lib/shared/domain/types.ts';
	import { INVOICE_STATUSES } from '#lib/shared/domain/constants.ts';
	import { formatDate, formatMoney } from '#lib/shared/lib/format.ts';
	import { runOperation } from '#lib/shared/lib/run-operation.ts';
	import { ChoiceSelect } from '#lib/shared/ui/choice-select/index.ts';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { PageHeader } from '#lib/shared/ui/page-header/index.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Textarea } from '#lib/shared/ui/primitives/textarea/index.js';
	import { DeleteButton } from '#lib/features/delete-entity/index.ts';

	let { invoice }: { invoice: Invoice } = $props();

	interface DraftLine {
		description: string;
		quantity: string;
		price: string;
		unit?: 'day';
	}

	const toDraft = (line: InvoiceLine): DraftLine => ({
		description: line.description,
		quantity: String(line.quantity),
		price: String(line.unitCents / 100),
		unit: line.unit
	});

	let lines = $state<DraftLine[]>(untrack(() => invoice.lines.map(toDraft)));
	let status = $state(untrack(() => invoice.status));
	let issueDate = $state(untrack(() => invoice.issueDate));
	let dueDate = $state(untrack(() => invoice.dueDate ?? ''));
	let taxPercent = $state(String(untrack(() => invoice.taxPercent)));
	let notes = $state(untrack(() => invoice.notes));
	let busy = $state(false);

	const isQuote = $derived(invoice.kind === 'quote');
	const statuses = $derived(
		INVOICE_STATUSES.filter((s) => (isQuote ? s !== 'paid' : s !== 'accepted'))
	);
	const parsed = $derived(
		lines.map((l) => ({
			description: l.description.trim(),
			quantity: Number(l.quantity) || 0,
			unitCents: Math.round((Number(l.price) || 0) * 100),
			unit: l.unit
		}))
	);
	const subtotal = $derived(
		parsed.reduce((sum, l) => sum + Math.round(l.quantity * l.unitCents), 0)
	);
	const tax = $derived(Math.round((subtotal * (Number(taxPercent) || 0)) / 100));
	const money = (cents: number) => formatMoney(cents, invoice.currency);
	const kindLabel = $derived(isQuote ? 'Quote' : 'Invoice');
	const from = $derived(page.data.profile?.name ?? '');

	async function save(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		await runOperation(
			'update_invoice',
			{
				invoice: invoice.id,
				status,
				issueDate,
				dueDate: dueDate || null,
				taxPercent: Number(taxPercent) || 0,
				notes,
				lines: parsed.filter((l) => l.description)
			},
			{ success: 'Saved' }
		);
		busy = false;
	}
</script>

<div class="mx-auto max-w-4xl space-y-8">
	<div class="space-y-8 print:hidden">
		<PageHeader title="{kindLabel} {invoice.number}">
			{#snippet eyebrow()}
				<a class="hover:underline" href={resolve('/invoices')}>Invoices</a>
			{/snippet}
			{#snippet actions()}
				<Button variant="outline" size="sm" onclick={() => window.print()}>
					<PrinterIcon />Print or save as PDF
				</Button>
				<DeleteButton
					operation="delete_invoice"
					input={{ invoice: invoice.id }}
					what="{kindLabel.toLowerCase()} {invoice.number}"
					consequence="Time and scope changes billed on it become unbilled again."
					redirectTo={resolve('/invoices')}
				/>
			{/snippet}
		</PageHeader>

		<form class="space-y-6" onsubmit={save}>
			<div class="grid gap-3 sm:grid-cols-4">
				<Field label="Status" for="inv-status">
					<ChoiceSelect
						id="inv-status"
						bind:value={status}
						options={statuses.map((value) => ({ value, label: value }))}
					/>
				</Field>
				<Field label="Issue date" for="inv-issue">
					<Input id="inv-issue" type="date" bind:value={issueDate} required />
				</Field>
				<Field label="Due date" for="inv-due">
					<Input id="inv-due" type="date" bind:value={dueDate} />
				</Field>
				<Field label="Tax %" for="inv-tax">
					<Input id="inv-tax" type="number" min="0" max="100" step="0.1" bind:value={taxPercent} />
				</Field>
			</div>

			<div class="space-y-2">
				<div
					class="hidden grid-cols-[1fr_5rem_7rem_2rem] gap-2 px-1 text-xs text-muted-foreground sm:grid"
				>
					<span>Description</span><span>Qty</span><span>Unit price</span><span></span>
				</div>
				{#each lines as line, i (i)}
					<div class="grid grid-cols-[1fr_5rem_7rem_2rem] items-center gap-2">
						<Input aria-label="Description" bind:value={line.description} />
						<Input
							aria-label={line.unit === 'day' ? 'Days' : 'Quantity'}
							type="number"
							min="0"
							step="0.01"
							bind:value={line.quantity}
						/>
						<Input
							aria-label="Unit price"
							type="number"
							min="0"
							step="0.01"
							bind:value={line.price}
						/>
						<Button
							type="button"
							variant="ghost"
							size="icon-sm"
							aria-label="Remove line"
							onclick={() => lines.splice(i, 1)}><XIcon /></Button
						>
					</div>
				{/each}
				<Button
					type="button"
					variant="ghost"
					size="sm"
					onclick={() => lines.push({ description: '', quantity: '1', price: '0' })}
				>
					<PlusIcon />Add line
				</Button>
			</div>

			<Field label="Notes" for="inv-notes" hint="Payment details and terms; shown on the document.">
				<Textarea id="inv-notes" bind:value={notes} rows={3} maxlength={5000} />
			</Field>
			<Button type="submit" disabled={busy}>Save</Button>
		</form>
	</div>

	<article
		class="space-y-8 rounded-lg border bg-white p-8 text-[#16241c] print:rounded-none print:border-0 print:p-0"
	>
		<header class="flex items-start justify-between gap-6">
			<div>
				<h2 class="text-2xl font-semibold">{kindLabel}</h2>
				<p class="font-mono text-sm">{invoice.number}</p>
			</div>
			<div class="text-right text-sm">
				<p>Issued {formatDate(issueDate, true)}</p>
				{#if dueDate}<p>Due {formatDate(dueDate, true)}</p>{/if}
			</div>
		</header>
		<div class="grid gap-6 text-sm sm:grid-cols-2">
			<div>
				<p class="text-xs text-[#667068] uppercase">From</p>
				<p class="font-medium">{from}</p>
			</div>
			<div>
				<p class="text-xs text-[#667068] uppercase">To</p>
				<p class="font-medium">{invoice.clientName ?? ''}</p>
				{#if invoice.clientEmail}<p>{invoice.clientEmail}</p>{/if}
			</div>
		</div>
		<table class="w-full text-sm">
			<thead>
				<tr class="border-b text-left text-xs text-[#667068] uppercase">
					<th class="py-2 font-medium">Description</th>
					<th class="w-20 py-2 text-right font-medium">Qty</th>
					<th class="w-28 py-2 text-right font-medium">Unit</th>
					<th class="w-28 py-2 text-right font-medium">Amount</th>
				</tr>
			</thead>
			<tbody>
				{#each parsed.filter((l) => l.description) as line, i (i)}
					<tr class="border-b">
						<td class="py-2">{line.description}</td>
						<td class="py-2 text-right tabular-nums">
							{line.quantity}{#if line.unit === 'day'}
								{line.quantity > 1 ? ' days' : ' day'}{/if}
						</td>
						<td class="py-2 text-right tabular-nums">{money(line.unitCents)}</td>
						<td class="py-2 text-right tabular-nums">
							{money(Math.round(line.quantity * line.unitCents))}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
		<dl class="ml-auto w-64 space-y-1 text-sm">
			<div class="flex justify-between">
				<dt>Subtotal</dt>
				<dd class="tabular-nums">{money(subtotal)}</dd>
			</div>
			{#if Number(taxPercent) > 0}
				<div class="flex justify-between">
					<dt>Tax {taxPercent}%</dt>
					<dd class="tabular-nums">{money(tax)}</dd>
				</div>
			{/if}
			<div class="flex justify-between border-t pt-1 text-base font-semibold">
				<dt>Total</dt>
				<dd class="tabular-nums">{money(subtotal + tax)}</dd>
			</div>
		</dl>
		{#if notes}<p class="text-sm whitespace-pre-line">{notes}</p>{/if}
	</article>
</div>
