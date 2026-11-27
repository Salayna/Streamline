<script lang="ts">
	import CopyPlusIcon from '@lucide/svelte/icons/copy-plus';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import type { EpicTemplate } from '#lib/shared/domain/types.ts';
	import { pluralize } from '#lib/shared/lib/format.ts';
	import { runOperation } from '#lib/shared/lib/run-operation.ts';
	import * as Dialog from '#lib/shared/ui/primitives/dialog/index.js';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { ChoiceSelect } from '#lib/shared/ui/choice-select/index.ts';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { DeleteButton } from '#lib/features/delete-entity/index.ts';

	let { projectKey }: { projectKey: string } = $props();

	const templates = $derived((page.data.templates ?? []) as EpicTemplate[]);
	let open = $state(false);
	let template = $state('');
	let title = $state('');
	let busy = $state(false);

	async function create(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		const outcome = await runOperation<{ key: string }>(
			'create_epic_from_template',
			{ project: projectKey, template, title: title.trim() || undefined },
			{ refresh: false }
		);
		busy = false;
		if (outcome.ok) {
			open = false;
			await goto(
				resolve('/projects/[project]/epics/[epic]', {
					project: projectKey,
					epic: outcome.result.key
				}),
				{ invalidateAll: true }
			);
		}
	}
</script>

{#if templates.length > 0}
	<Dialog.Root bind:open>
		<Dialog.Trigger>
			{#snippet child({ props })}
				<Button {...props} variant="outline"><CopyPlusIcon />From template</Button>
			{/snippet}
		</Dialog.Trigger>
		<Dialog.Content class="sm:max-w-md">
			<form class="grid gap-4" onsubmit={create}>
				<Dialog.Header>
					<Dialog.Title>New epic from a template</Dialog.Title>
					<Dialog.Description>
						Creates an epic with the template's tasks and specs, all not started.
					</Dialog.Description>
				</Dialog.Header>
				<Field label="Template" for="from-template">
					<ChoiceSelect
						id="from-template"
						bind:value={template}
						placeholder="Choose a template"
						options={templates.map((t) => ({
							value: t.id,
							label: `${t.name} · ${pluralize(t.taskCount, 'task')}`
						}))}
					/>
				</Field>
				<Field
					label="Epic title"
					for="from-template-title"
					hint="Optional; defaults to the template's."
				>
					<Input id="from-template-title" bind:value={title} maxlength={200} />
				</Field>
				{#if template}
					<div class="flex justify-start">
						<DeleteButton
							operation="delete_epic_template"
							input={{ template }}
							what="this template"
							consequence="Epics made from it are not affected."
							label="Delete template"
						/>
					</div>
				{/if}
				<Dialog.Footer>
					<Button type="button" variant="outline" onclick={() => (open = false)}>Cancel</Button>
					<Button type="submit" disabled={busy || !template}>Create epic</Button>
				</Dialog.Footer>
			</form>
		</Dialog.Content>
	</Dialog.Root>
{/if}
