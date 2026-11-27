<script lang="ts">
	import BookmarkPlusIcon from '@lucide/svelte/icons/bookmark-plus';
	import { untrack } from 'svelte';
	import { runOperation } from '#lib/shared/lib/run-operation.ts';
	import * as Dialog from '#lib/shared/ui/primitives/dialog/index.js';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';

	let { epic }: { epic: { id: string; title: string } } = $props();

	let open = $state(false);
	let name = $state(untrack(() => epic.title));
	let busy = $state(false);

	async function save(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		const outcome = await runOperation(
			'save_epic_template',
			{ epic: epic.id, name },
			{ success: `Saved template “${name}”` }
		);
		busy = false;
		if (outcome.ok) open = false;
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Trigger>
		{#snippet child({ props })}
			<Button {...props} variant="outline" size="sm"><BookmarkPlusIcon />Save as template</Button>
		{/snippet}
	</Dialog.Trigger>
	<Dialog.Content class="sm:max-w-md">
		<form class="grid gap-4" onsubmit={save}>
			<Dialog.Header>
				<Dialog.Title>Save this plan as a template</Dialog.Title>
				<Dialog.Description>
					Keeps the tasks and specs, not the progress. Use it to start the next epic of the same
					kind. A template with the same name is replaced.
				</Dialog.Description>
			</Dialog.Header>
			<Field label="Template name" for="template-name">
				<Input id="template-name" bind:value={name} maxlength={100} required />
			</Field>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (open = false)}>Cancel</Button>
				<Button type="submit" disabled={busy || !name.trim()}>Save template</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
