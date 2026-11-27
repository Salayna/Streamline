<script lang="ts">
	import { resolve } from '$app/paths';
	import type { TimeSuggestion } from '#lib/shared/domain/types.ts';
	import { formatMinutes, relativeTime } from '#lib/shared/lib/format.ts';
	import { runOperation } from '#lib/shared/lib/run-operation.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';

	let { suggestions }: { suggestions: TimeSuggestion[] } = $props();
	const SHOWN = 3;
	const shown = $derived(suggestions.slice(0, SHOWN));
</script>

{#if shown.length > 0}
	<section class="space-y-1" aria-labelledby="log-this">
		<h2 id="log-this" class="text-[13px] font-medium text-muted-foreground">Log this?</h2>
		<ul class="divide-y divide-border border-y">
			{#each shown as item (item.sessionId + item.taskKey)}
				<li class="flex flex-wrap items-center gap-x-3 gap-y-1 px-2 py-2 text-[13px]">
					<span class="min-w-0 flex-1">
						<span class="text-muted-foreground">{item.actor} worked on</span>
						<a
							class="hover:underline"
							href={resolve('/projects/[project]/epics/[epic]/tasks/[task]', {
								project: item.projectKey,
								epic: item.epicKey,
								task: item.taskKey
							})}
						>
							<span class="font-mono text-xs">{item.taskKey}</span>
							{item.taskTitle}
						</a>
						<span class="text-xs text-muted-foreground">· {relativeTime(item.at)}</span>
					</span>
					<Button
						size="sm"
						variant="outline"
						onclick={() =>
							runOperation(
								'log_time_suggestion',
								{ session: item.sessionId, task: item.taskKey },
								{ success: `Logged ${formatMinutes(item.minutes)}` }
							)}
					>
						Log {formatMinutes(item.minutes)}
					</Button>
					<Button
						size="sm"
						variant="ghost"
						onclick={() =>
							runOperation('dismiss_time_suggestion', {
								session: item.sessionId,
								task: item.taskKey
							})}
					>
						Dismiss
					</Button>
				</li>
			{/each}
		</ul>
	</section>
{/if}
