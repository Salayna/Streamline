<script lang="ts">
	import PlayIcon from '@lucide/svelte/icons/play';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import type { Focus } from '#lib/shared/domain/types.ts';
	import { runOperation } from '#lib/shared/lib/run-operation.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';

	/** Past this many tasks in progress, starting another is discouraged. */
	const WIP_LIMIT = 3;

	let { focus }: { focus: Focus } = $props();
	let index = $state(0);

	const candidate = $derived(
		focus.candidates.length ? focus.candidates[index % focus.candidates.length] : null
	);
	async function start() {
		if (!candidate) return;
		const outcome = await runOperation('start_timer', { task: candidate.key }, { refresh: false });
		if (outcome.ok)
			await goto(
				resolve('/projects/[project]/epics/[epic]/tasks/[task]', {
					project: candidate.projectKey,
					epic: candidate.epicKey,
					task: candidate.key
				}),
				{ invalidateAll: true }
			);
	}
</script>

{#if candidate && !page.data.timer}
	<section class="space-y-2" aria-labelledby="now-title">
		<h2 class="text-[13px] font-medium text-muted-foreground">Now</h2>
		<div class="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border bg-card px-4 py-3">
			<div class="min-w-0 flex-1">
				<a
					id="now-title"
					class="block truncate text-base font-medium hover:underline"
					href={resolve('/projects/[project]/epics/[epic]/tasks/[task]', {
						project: candidate.projectKey,
						epic: candidate.epicKey,
						task: candidate.key
					})}
				>
					{candidate.title}
				</a>
				<p class="text-xs text-muted-foreground">
					<span class="font-mono">{candidate.key}</span> · {candidate.projectName} ·
					{candidate.status === 'in_progress' ? 'already started' : 'next in line'}
				</p>
			</div>
			<div class="flex items-center gap-2">
				{#if focus.candidates.length > 1}
					<Button variant="ghost" size="sm" onclick={() => index++}>Not this one</Button>
				{/if}
				<Button size="sm" onclick={start}><PlayIcon />Start</Button>
			</div>
		</div>
		{#if focus.activeCount > WIP_LIMIT}
			<p class="text-xs text-warning">
				{focus.activeCount} tasks are in progress. Finish one before starting more.
			</p>
		{/if}
	</section>
{/if}
