<script lang="ts">
	import ChevronLeftIcon from '@lucide/svelte/icons/chevron-left';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import type { PlanWeek } from '#lib/shared/domain/types.ts';
	import { formatMinutes } from '#lib/shared/lib/format.ts';
	import { runOperation } from '#lib/shared/lib/run-operation.ts';
	import { PageHeader } from '#lib/shared/ui/page-header/index.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';

	let { week }: { week: PlanWeek } = $props();

	const DAY_MS = 24 * 60 * 60 * 1000;
	const shift = (day: string, days: number) =>
		new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
	const today = new Date().toISOString().slice(0, 10);
	const label = (day: string) =>
		new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, {
			weekday: 'short',
			day: 'numeric',
			month: 'short',
			timeZone: 'UTC'
		});

	let cap = $state(String(untrack(() => week.activeClients.cap)));
	const over = $derived(week.activeClients.names.length > week.activeClients.cap);
	const totalMinutes = $derived(week.days.reduce((sum, d) => sum + d.trackedMinutes, 0));
</script>

<div class="mx-auto max-w-4xl space-y-8">
	<PageHeader title="Week">
		{#snippet description()}{formatMinutes(totalMinutes)} tracked this week.{/snippet}
		{#snippet actions()}
			<Button
				variant="outline"
				size="icon-sm"
				aria-label="Previous week"
				href={`${resolve('/week')}?start=${shift(week.days[0].day, -7)}`}
			>
				<ChevronLeftIcon />
			</Button>
			<Button variant="outline" size="sm" href={resolve('/week')}>This week</Button>
			<Button
				variant="outline"
				size="icon-sm"
				aria-label="Next week"
				href={`${resolve('/week')}?start=${shift(week.days[0].day, 7)}`}
			>
				<ChevronRightIcon />
			</Button>
		{/snippet}
	</PageHeader>

	<section class="space-y-2" aria-labelledby="client-cap">
		<h2 id="client-cap" class="text-[13px] font-medium text-muted-foreground">
			Clients you juggle
		</h2>
		<div
			class="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-card px-4 py-3 text-[13px]"
		>
			<span class={over ? 'font-medium text-warning' : ''}>
				{week.activeClients.names.length} of {week.activeClients.cap}
			</span>
			<span class="min-w-0 flex-1 truncate text-muted-foreground">
				{week.activeClients.names.join(', ') || 'No client has an active project'}
			</span>
			<form
				class="flex items-center gap-2 text-xs text-muted-foreground"
				onsubmit={(event) => {
					event.preventDefault();
					void runOperation(
						'set_client_cap',
						{ cap: Math.round(Number(cap)) },
						{ success: 'Cap saved' }
					);
				}}
			>
				<label for="cap">Cap</label>
				<Input id="cap" class="h-7 w-16" type="number" min="1" max="20" bind:value={cap} />
				<Button type="submit" variant="outline" size="sm">Set</Button>
			</form>
		</div>
		{#if over}
			<p class="text-xs text-warning">
				You have more active clients than your cap. Finish or pause a project before taking on
				another.
			</p>
		{/if}
	</section>

	<ul class="divide-y divide-border border-y">
		{#each week.days as day (day.day)}
			<li class="grid gap-x-4 gap-y-1 px-2 py-3 text-[13px] sm:grid-cols-[7rem_1fr_auto]">
				<span class={day.day === today ? 'font-medium text-brand' : 'text-muted-foreground'}>
					{label(day.day)}
				</span>
				<ul class="space-y-1">
					{#each day.planned as task (task.key)}
						<li>
							<a
								class="hover:underline"
								href={resolve('/projects/[project]/epics/[epic]/tasks/[task]', {
									project: task.projectKey,
									epic: task.epicKey,
									task: task.key
								})}
							>
								<span class="font-mono text-xs text-muted-foreground">{task.key}</span>
								{task.title}
							</a>
							<span class="text-xs text-muted-foreground">
								· {task.clientName ?? task.projectName}
							</span>
						</li>
					{:else}
						<li class="text-muted-foreground">Nothing planned</li>
					{/each}
				</ul>
				<span class="font-mono text-xs text-muted-foreground tabular-nums">
					{day.trackedMinutes > 0 ? formatMinutes(day.trackedMinutes) : ''}
				</span>
			</li>
		{/each}
	</ul>
</div>
