<script lang="ts">
	import { onMount } from 'svelte';
	import FolderKanbanIcon from '@lucide/svelte/icons/folder-kanban';
	import { resolve } from '$app/paths';
	import type {
		Activity,
		Focus,
		InboxItem,
		Invoice,
		PageView,
		ProjectSummary,
		TimeSuggestion,
		WaitingItem
	} from '#lib/shared/domain/types.ts';
	import { PageHeader } from '#lib/shared/ui/page-header/index.ts';
	import { EmptyState } from '#lib/shared/ui/empty-state/index.ts';
	import { Section } from '#lib/shared/ui/section/index.ts';
	import { ProjectCard } from '#lib/entities/project/index.ts';
	import { cn } from '#lib/shared/lib/utils.ts';
	import { CreateProjectDialog } from '#lib/features/project-form/index.ts';
	import { PROJECT_ZONE, useProjectOrder } from '#lib/features/reorder-projects/index.ts';
	import { ActivityFeed } from '#lib/widgets/activity-feed/index.ts';
	import NeedsYou from './NeedsYou.svelte';
	import NowCard from './NowCard.svelte';
	import TimeSuggestions from './TimeSuggestions.svelte';
	import type { PipelineStage } from '#lib/shared/domain/constants.ts';

	let {
		projects,
		activity,
		inbox,
		waiting,
		focus,
		suggestions,
		awaiting,
		stages,
		name
	}: {
		projects: ProjectSummary[];
		activity: PageView<Activity>;
		inbox: InboxItem[];
		waiting: WaitingItem[];
		focus: Focus;
		suggestions: TimeSuggestion[];
		awaiting: Invoice[];
		stages: Record<string, PipelineStage>;
		name: string | null;
	} = $props();

	let greeting = $state('Hello');
	onMount(() => {
		const hour = new Date().getHours();
		greeting =
			hour < 5
				? 'Good night'
				: hour < 12
					? 'Good morning'
					: hour < 18
						? 'Good afternoon'
						: 'Good evening';
	});

	const order = useProjectOrder(() => projects);
	const { sortable } = order;
	const dropBefore = $derived(sortable.active ? sortable.over?.beforeId : undefined);
</script>

{#snippet dropBar()}
	<div class="absolute inset-x-0 -top-px z-10 h-0.5 bg-brand" aria-hidden="true"></div>
{/snippet}

<div class="mx-auto max-w-5xl space-y-8">
	<PageHeader title={name ? `${greeting}, ${name}` : greeting}>
		{#snippet actions()}<CreateProjectDialog />{/snippet}
	</PageHeader>

	<NowCard {focus} />

	<TimeSuggestions {suggestions} />

	<NeedsYou items={inbox} {waiting} {awaiting} />

	<div class="space-y-8">
		<Section title="All projects" count={projects.length}>
			{#if projects.length === 0}
				<EmptyState
					title="No projects yet"
					description="Create one here, or let an agent call create_project through the API or MCP."
				>
					{#snippet icon()}<FolderKanbanIcon />{/snippet}
					{#snippet action()}<CreateProjectDialog />{/snippet}
				</EmptyState>
			{:else}
				<div class="divide-y divide-border border-y" {@attach sortable.zone(PROJECT_ZONE)}>
					{#each order.projects as project, index (project.id)}
						<div class="relative">
							{#if dropBefore === project.id}{@render dropBar()}{/if}
							<ProjectCard
								{project}
								stage={stages[project.id]}
								href={resolve('/projects/[project]', { project: project.key })}
								class={cn(
									'flex-1 cursor-grab touch-manipulation select-none [-webkit-touch-callout:none]',
									sortable.active?.id === project.id && 'opacity-40'
								)}
								{@attach sortable.item(project.id, PROJECT_ZONE)}
							/>
							{#if dropBefore === null && index === order.projects.length - 1}
								<div
									class="absolute inset-x-0 -bottom-px z-10 h-0.5 bg-brand"
									aria-hidden="true"
								></div>
							{/if}
						</div>
					{/each}
				</div>
			{/if}
		</Section>
		<ActivityFeed
			items={activity.items}
			page={activity.page}
			pageCount={activity.pageCount}
			total={activity.total}
			pageSize={activity.pageSize}
			title="Recent activity"
			projects={Object.fromEntries(projects.map((p) => [p.id, { key: p.key, name: p.name }]))}
		/>
	</div>
</div>
