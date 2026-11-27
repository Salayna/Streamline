<script lang="ts">
	import type { ProjectTime } from '#lib/shared/domain/types.ts';
	import { formatMinutes, formatMoney } from '#lib/shared/lib/format.ts';
	import { ProgressBar } from '#lib/shared/ui/progress/index.ts';

	let { time }: { time: ProjectTime } = $props();
	const over = $derived((time.budgetUsedPercent ?? 0) > time.progressPercent);
</script>

{#if time.minutes === 0}
	<p class="text-[13px] text-muted-foreground">
		No time tracked yet. Start a timer or log time on a task.
	</p>
{:else}
	<div class="space-y-4">
		<div class="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-[13px]">
			<span><span class="font-mono tabular-nums">{formatMinutes(time.minutes)}</span> tracked</span>
			{#if time.valueCents !== null}
				<span>
					worth <span class="font-mono tabular-nums"
						>{formatMoney(time.valueCents, time.currency)}</span
					>
				</span>
			{:else}
				<span class="text-muted-foreground">Set a client with an hourly rate to see its value.</span
				>
			{/if}
		</div>

		{#if time.estimateMinutes > 0}
			<p class="text-[13px] text-muted-foreground">
				Estimated {formatMinutes(time.estimateMinutes)} on the tasks that have an estimate; tracked
				<span class="font-mono tabular-nums">{formatMinutes(time.trackedOnEstimatedMinutes)}</span>
				on them{time.trackedOnEstimatedMinutes > time.estimateMinutes ? ', over the estimate' : ''}.
			</p>
		{/if}

		{#if time.budgetUsedPercent !== null && time.budgetCents !== null}
			<div class="space-y-2">
				<div class="space-y-1">
					<div class="flex justify-between text-xs text-muted-foreground">
						<span>Budget used</span>
						<span class="font-mono tabular-nums">
							{time.budgetUsedPercent}% of {formatMoney(time.budgetCents, time.currency)}
						</span>
					</div>
					<ProgressBar
						value={time.budgetUsedPercent}
						tone={over ? 'warning' : 'brand'}
						label="Budget used"
					/>
				</div>
				<div class="space-y-1">
					<div class="flex justify-between text-xs text-muted-foreground">
						<span>Work done</span>
						<span class="font-mono tabular-nums">{time.progressPercent}%</span>
					</div>
					<ProgressBar value={time.progressPercent} tone="status-done" label="Work done" />
				</div>
				{#if over}
					<p class="text-xs text-warning">
						The budget is being used faster than the work is getting done.
					</p>
				{/if}
			</div>
		{/if}

		<ul class="divide-y divide-border border-y text-[13px]">
			{#each time.byTask as task (task.key)}
				<li class="flex items-center gap-3 px-2 py-1.5">
					<span class="font-mono text-xs text-muted-foreground">{task.key}</span>
					<span class="min-w-0 flex-1 truncate">{task.title}</span>
					<span class="font-mono tabular-nums">{formatMinutes(task.minutes)}</span>
				</li>
			{/each}
		</ul>
	</div>
{/if}
