<script lang="ts">
	import PlayIcon from '@lucide/svelte/icons/play';
	import SquareIcon from '@lucide/svelte/icons/square';
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import type { Task, TimeEntry } from '#lib/shared/domain/types.ts';
	import { formatMinutes, relativeTime } from '#lib/shared/lib/format.ts';
	import { runOperation } from '#lib/shared/lib/run-operation.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { DeleteButton } from '#lib/features/delete-entity/index.ts';

	let {
		task,
		entries,
		estimate,
		planDay
	}: { task: Task; entries: TimeEntry[]; estimate: number | null; planDay: string | null } =
		$props();

	let minutes = $state('');
	let note = $state('');
	let busy = $state(false);
	let day = $state(untrack(() => planDay ?? ''));
	let estimateHours = $state(untrack(() => (estimate === null ? '' : String(estimate / 60))));

	const running = $derived(page.data.timer?.taskKey === task.key);
	const total = $derived(entries.reduce((sum, e) => sum + (e.minutes ?? 0), 0));

	async function savePlan(value: string | null) {
		if (value === null) day = '';
		await runOperation(
			'plan_task',
			{ task: task.id, day: value },
			{ success: value ? 'Planned' : 'Unplanned' }
		);
	}

	async function saveEstimate() {
		const hours = Number(estimateHours);
		await runOperation(
			'set_task_estimate',
			{
				task: task.id,
				minutes: String(estimateHours).trim() === '' ? null : Math.round(hours * 60)
			},
			{ success: 'Estimate saved' }
		);
	}

	async function log(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		const outcome = await runOperation(
			'log_time',
			{ task: task.id, minutes: Math.round(Number(minutes)), note },
			{ success: 'Time logged' }
		);
		busy = false;
		if (outcome.ok) minutes = note = '';
	}
</script>

<div class="space-y-3">
	<div class="flex flex-wrap items-center gap-3">
		{#if running}
			<Button
				size="sm"
				onclick={() => runOperation('stop_timer', {}, { success: 'Timer stopped' })}
			>
				<SquareIcon />Stop timer
			</Button>
		{:else}
			<Button
				size="sm"
				variant="outline"
				onclick={() => runOperation('start_timer', { task: task.id })}
			>
				<PlayIcon />Start timer
			</Button>
		{/if}
		<span class="text-[13px] text-muted-foreground">
			{total > 0 ? `${formatMinutes(total)} tracked` : 'Nothing tracked yet'}
			{#if estimate !== null}
				· estimate {formatMinutes(estimate)}{total > estimate
					? `, over by ${formatMinutes(total - estimate)}`
					: ''}
			{/if}
		</span>
		<form
			class="ml-auto flex items-center gap-2 text-xs text-muted-foreground"
			onsubmit={(event) => {
				event.preventDefault();
				void saveEstimate();
			}}
		>
			<label for="task-estimate">Estimate (hours)</label>
			<Input
				id="task-estimate"
				class="h-7 w-20"
				type="number"
				min="0"
				step="0.25"
				bind:value={estimateHours}
			/>
			<Button type="submit" variant="outline" size="sm">Set</Button>
		</form>
	</div>

	<form
		class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
		onsubmit={(event) => {
			event.preventDefault();
			void savePlan(day || null);
		}}
	>
		<label for="task-plan-day">Plan for</label>
		<Input id="task-plan-day" class="h-7 w-40" type="date" bind:value={day} />
		<Button type="submit" variant="outline" size="sm" disabled={!day}>Set</Button>
		{#if planDay}
			<Button type="button" variant="ghost" size="sm" onclick={() => savePlan(null)}>Clear</Button>
		{/if}
	</form>

	<form class="flex flex-wrap items-center gap-2" onsubmit={log}>
		<Input
			class="w-24"
			type="number"
			min="1"
			max="1440"
			placeholder="Minutes"
			aria-label="Minutes"
			bind:value={minutes}
			required
		/>
		<Input
			class="min-w-0 flex-1"
			placeholder="Note (optional)"
			aria-label="Note"
			bind:value={note}
		/>
		<Button type="submit" size="sm" variant="outline" disabled={busy || !minutes}>Log time</Button>
	</form>

	{#if entries.length > 0}
		<ul class="divide-y divide-border border-y text-[13px]">
			{#each entries as entry (entry.id)}
				<li class="flex items-center gap-3 px-2 py-1.5">
					<span class="w-14 shrink-0 font-mono tabular-nums">
						{entry.minutes === null ? 'running' : formatMinutes(entry.minutes)}
					</span>
					<span class="min-w-0 flex-1 truncate text-muted-foreground">{entry.note}</span>
					<span class="shrink-0 text-xs text-muted-foreground">{relativeTime(entry.startedAt)}</span
					>
					{#if entry.minutes !== null}
						<DeleteButton
							operation="delete_time_entry"
							input={{ entry: entry.id }}
							what="this time entry"
							consequence="The logged time is removed."
						/>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</div>
