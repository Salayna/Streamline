<script lang="ts">
	import { ProgressBar } from '#lib/shared/ui/progress/index.ts';
	import { RelativeTime } from '#lib/shared/ui/relative-time/index.ts';
	import { artifactSrcdoc } from '#lib/entities/spec/lib/artifact-srcdoc.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const view = $derived(data.view);
</script>

<svelte:head>
	<title>{view.projectName} · Status</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<main class="mx-auto max-w-2xl space-y-10 px-5 py-12">
	<header class="space-y-2">
		{#if view.clientName}
			<p class="font-mono text-xs tracking-wider text-muted-foreground uppercase">
				{view.clientName}
			</p>
		{/if}
		<h1 class="font-display text-3xl text-balance">{view.projectName}</h1>
		<div class="space-y-1.5 pt-2">
			<div class="flex items-baseline justify-between text-sm">
				<span class="text-muted-foreground">Overall progress</span>
				<span class="font-mono tabular-nums">{view.percent}%</span>
			</div>
			<ProgressBar value={view.percent} tone="status-done" label="Overall progress" />
		</div>
	</header>

	{#if view.waitingOnClient.length > 0}
		<section class="space-y-3 rounded-lg border border-warning/40 bg-warning/10 p-5">
			<h2 class="font-display text-lg">What I need from you</h2>
			<ul class="space-y-2">
				{#each view.waitingOnClient as item, i (i)}
					<li>
						<p class="font-medium">{item.title}</p>
						{#if item.reason}<p class="text-sm text-muted-foreground">{item.reason}</p>{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<section class="space-y-3">
		<h2 class="font-display text-lg">Shipped this week</h2>
		{#if view.shippedThisWeek.length === 0}
			<p class="text-sm text-muted-foreground">Nothing finished this week.</p>
		{:else}
			<ul class="divide-y divide-border rounded-lg border bg-card px-4">
				{#each view.shippedThisWeek as item, i (i)}
					<li class="py-2.5">
						<p>{item.title}</p>
						<p class="text-xs text-muted-foreground">{item.epicTitle}</p>
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	{#if view.calculatorHtml}
		<section class="space-y-3">
			<h2 class="font-display text-lg">Estimate your project</h2>
			<iframe
				title="Quote calculator"
				sandbox="allow-scripts"
				srcdoc={artifactSrcdoc(view.calculatorHtml)}
				class="h-96 w-full rounded-lg border bg-white"
			></iframe>
		</section>
	{/if}

	<section class="space-y-4">
		<h2 class="font-display text-lg">Plan</h2>
		{#each view.epics as epic, i (i)}
			<div class="space-y-2 rounded-lg border bg-card p-4">
				<div class="flex items-baseline justify-between gap-3">
					<h3 class="font-medium">{epic.title}</h3>
					<span class="font-mono text-xs text-muted-foreground tabular-nums">{epic.percent}%</span>
				</div>
				<ul class="space-y-1 text-sm">
					{#each epic.tasks as task, i (i)}
						<li class="flex items-start gap-2">
							<span
								class="mt-1.5 size-2 shrink-0 rounded-full {task.status === 'done'
									? 'bg-status-done'
									: task.status === 'in_progress'
										? 'bg-status-in-progress'
										: 'bg-status-todo'}"
							></span>
							<span class={task.status === 'done' ? 'text-muted-foreground' : ''}>{task.title}</span
							>
						</li>
					{/each}
				</ul>
			</div>
		{/each}
	</section>

	<footer class="text-xs text-muted-foreground">
		Updated <RelativeTime value={view.generatedAt} />
	</footer>
</main>
