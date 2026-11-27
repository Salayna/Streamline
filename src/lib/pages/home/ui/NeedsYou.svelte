<script lang="ts">
	import InboxIcon from '@lucide/svelte/icons/inbox';
	import { resolve } from '$app/paths';
	import { WAITING_ON_LABELS } from '#lib/shared/domain/constants.ts';
	import type { InboxItem, Invoice, WaitingItem } from '#lib/shared/domain/types.ts';
	import { formatMoney } from '#lib/shared/lib/format.ts';
	import { RelativeTime } from '#lib/shared/ui/relative-time/index.ts';

	let {
		items,
		waiting,
		awaiting
	}: { items: InboxItem[]; waiting: WaitingItem[]; awaiting: Invoice[] } = $props();

	const SHOWN = 5;
	const onYou = $derived(waiting.filter((w) => w.waitingOn === 'you'));
	const onOthers = $derived(waiting.filter((w) => w.waitingOn !== 'you'));
	const waitingKeys = $derived(new Set(onYou.map((w) => w.key)));
	const shown = $derived(items.filter((i) => !waitingKeys.has(i.key)).slice(0, SHOWN));

	const taskHref = (item: { projectKey: string; epicKey: string; key: string }) =>
		resolve('/projects/[project]/epics/[epic]/tasks/[task]', {
			project: item.projectKey,
			epic: item.epicKey,
			task: item.key
		});

	const href = (item: InboxItem) =>
		item.kind === 'epic'
			? resolve('/projects/[project]/epics/[epic]', {
					project: item.projectKey,
					epic: item.epicKey
				})
			: taskHref(item);
</script>

<section class="space-y-1" aria-labelledby="needs-you">
	<div class="flex items-baseline justify-between gap-3">
		<h2 id="needs-you" class="text-[13px] font-medium text-muted-foreground">Needs you</h2>
		{#if items.length > SHOWN}
			<a class="text-sm text-muted-foreground hover:underline" href={resolve('/inbox')}>
				See all {items.length}
			</a>
		{/if}
	</div>
	{#if onYou.length === 0 && shown.length === 0}
		<p class="flex items-center gap-2 px-2 py-2 text-[13px] text-muted-foreground">
			<InboxIcon class="size-4" /> Nothing is waiting on you.
		</p>
	{:else}
		<ul class="divide-y divide-border border-y">
			{#each onYou as item (item.key)}
				<li>
					<a
						class="flex items-baseline gap-3 px-2 py-2 text-[13px] hover:bg-sunken"
						href={taskHref(item)}
					>
						<span class="font-mono text-xs text-muted-foreground">{item.key}</span>
						<span class="min-w-0 flex-1">
							<span class="block truncate">{item.title}</span>
							{#if item.reason}
								<span class="block truncate text-xs text-muted-foreground">{item.reason}</span>
							{/if}
						</span>
						<span class="shrink-0 text-xs font-medium text-warning">Waiting on you</span>
						<span class="shrink-0 text-xs text-muted-foreground">
							<RelativeTime value={item.since} />
						</span>
					</a>
				</li>
			{/each}
			{#each shown as item (item.key)}
				<li>
					<a
						class="flex items-baseline gap-3 px-2 py-2 text-[13px] hover:bg-sunken"
						href={href(item)}
					>
						<span class="font-mono text-xs text-muted-foreground">{item.key}</span>
						<span class="min-w-0 flex-1 truncate">{item.title}</span>
						<span class="shrink-0 text-xs text-muted-foreground">
							<RelativeTime value={item.flaggedAt} />
						</span>
					</a>
				</li>
			{/each}
		</ul>
	{/if}
</section>

{#if onOthers.length > 0 || awaiting.length > 0}
	<section class="space-y-1" aria-labelledby="waiting-others">
		<h2 id="waiting-others" class="text-[13px] font-medium text-muted-foreground">
			Waiting on others
		</h2>
		<ul class="divide-y divide-border border-y">
			{#each onOthers as item (item.key)}
				<li>
					<a
						class="flex items-baseline gap-3 px-2 py-2 text-[13px] hover:bg-sunken"
						href={taskHref(item)}
					>
						<span class="font-mono text-xs text-muted-foreground">{item.key}</span>
						<span class="min-w-0 flex-1">
							<span class="block truncate">{item.title}</span>
							{#if item.reason}
								<span class="block truncate text-xs text-muted-foreground">{item.reason}</span>
							{/if}
						</span>
						<span class="shrink-0 text-xs text-muted-foreground">
							{item.waitingOn ? WAITING_ON_LABELS[item.waitingOn] : 'Blocked'} ·
							<RelativeTime value={item.since} />
						</span>
					</a>
				</li>
			{/each}
			{#each awaiting as invoice (invoice.id)}
				<li>
					<a
						class="flex items-baseline gap-3 px-2 py-2 text-[13px] hover:bg-sunken"
						href={resolve('/invoices/[id]', { id: invoice.id })}
					>
						<span class="font-mono text-xs text-muted-foreground">{invoice.number}</span>
						<span class="min-w-0 flex-1 truncate">
							{invoice.kind === 'quote' ? 'Quote' : 'Invoice'} for {invoice.clientName ??
								'no client'},
							{formatMoney(invoice.totalCents, invoice.currency)}
						</span>
						<span class="shrink-0 text-xs text-muted-foreground">
							{invoice.kind === 'quote' ? 'Not accepted' : 'Unpaid'} ·
							<RelativeTime value={invoice.issueDate} />
						</span>
					</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}
