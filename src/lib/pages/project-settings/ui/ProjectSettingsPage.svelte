<script lang="ts">
	import { resolve } from '$app/paths';
	import type {
		Client,
		Invoice,
		Project,
		ProjectBusiness,
		ProjectTime,
		ScopeChange,
		TicketingConnection,
		TicketProviderInfo
	} from '#lib/shared/domain/types.ts';
	import { PageHeader } from '#lib/shared/ui/page-header/index.ts';
	import { Section } from '#lib/shared/ui/section/index.ts';
	import { ProjectDetailsForm, TicketingForm } from '#lib/features/configure-ticketing/index.ts';
	import { ProjectBilling } from '#lib/features/project-billing/index.ts';
	import { ProjectTimeSummary } from '#lib/features/project-time/index.ts';
	import { ProjectBusinessForm } from '#lib/features/project-business/index.ts';
	import { DeleteButton } from '#lib/features/delete-entity/index.ts';
	import { Crumbs } from '#lib/widgets/app-shell/index.ts';

	interface Props {
		project: Project;
		providers: TicketProviderInfo[];
		connections: TicketingConnection[];
		clients: Client[];
		business: ProjectBusiness;
		time: ProjectTime;
		invoices: Invoice[];
		scope: ScopeChange[];
	}

	let { project, providers, connections, clients, business, time, invoices, scope }: Props =
		$props();
</script>

<div class="max-w-3xl space-y-10">
	<PageHeader title="Settings">
		{#snippet eyebrow()}
			<Crumbs
				items={[
					{ label: project.name, href: resolve('/projects/[project]', { project: project.key }) },
					{ label: 'Settings' }
				]}
			/>
		{/snippet}
	</PageHeader>

	<Section title="Project">
		<div class="rounded-xl border bg-card p-5"><ProjectDetailsForm {project} /></div>
	</Section>

	<Section title="Client and sharing">
		<div class="rounded-xl border bg-card p-5">
			<ProjectBusinessForm {project} {clients} {business} />
		</div>
	</Section>

	<Section title="Time and budget">
		<div class="rounded-xl border bg-card p-5"><ProjectTimeSummary {time} /></div>
	</Section>

	<Section title="Billing">
		<div class="rounded-xl border bg-card p-5">
			<ProjectBilling {project} {invoices} {scope} currency={time.currency} />
		</div>
	</Section>

	<Section title="Ticketing (optional)">
		<div class="rounded-xl border bg-card p-5">
			<TicketingForm {project} {providers} {connections} />
		</div>
	</Section>

	<Section title="Danger zone">
		<div
			class="flex items-center justify-between gap-4 rounded-xl border border-danger/30 bg-card p-5"
		>
			<div>
				<p class="text-sm font-medium">Delete this project</p>
				<p class="text-sm text-muted-foreground">
					Removes every epic, task, spec and log. External tickets are not touched.
				</p>
			</div>
			<DeleteButton
				operation="delete_project"
				input={{ project: project.id }}
				what="project {project.key}"
				consequence="Every epic, task, spec and log in it is deleted. This cannot be undone."
				redirectTo={resolve('/')}
				label="Delete"
			/>
		</div>
	</Section>
</div>
