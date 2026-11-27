<script lang="ts">
	import SquareIcon from '@lucide/svelte/icons/square';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import type { RunningTimer } from '#lib/shared/domain/types.ts';
	import { formatClock } from '#lib/shared/lib/format.ts';
	import { runOperation } from '#lib/shared/lib/run-operation.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';

	let { timer, onnavigate }: { timer: RunningTimer | null; onnavigate?: () => void } = $props();

	let nowMs = $state(Date.now());
	onMount(() => {
		const id = setInterval(() => (nowMs = Date.now()), 1000);
		return () => clearInterval(id);
	});

	const elapsed = $derived(timer ? formatClock(nowMs - Date.parse(timer.startedAt)) : '');
</script>

{#if timer}
	<div class="flex items-center gap-2 rounded-md border bg-card px-2 py-1.5 text-[13px]">
		<span class="size-1.5 shrink-0 animate-pulse rounded-full bg-brand" aria-hidden="true"></span>
		<a
			class="min-w-0 flex-1 truncate hover:underline"
			href={resolve('/projects/[project]/epics/[epic]/tasks/[task]', {
				project: timer.projectKey,
				epic: timer.epicKey,
				task: timer.taskKey
			})}
			onclick={onnavigate}
			title={timer.taskTitle}
		>
			<span class="font-mono text-xs text-muted-foreground">{timer.taskKey}</span>
			<span class="font-mono tabular-nums">{elapsed}</span>
		</a>
		<Button
			variant="ghost"
			size="icon-sm"
			aria-label="Stop timer"
			onclick={() => runOperation('stop_timer', {}, { success: 'Timer stopped' })}
		>
			<SquareIcon />
		</Button>
	</div>
{/if}
