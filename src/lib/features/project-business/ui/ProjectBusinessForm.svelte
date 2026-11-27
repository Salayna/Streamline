<script lang="ts">
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import CopyIcon from '@lucide/svelte/icons/copy';
	import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
	import {
		PIPELINE_LABELS,
		PIPELINE_STAGES,
		type PipelineStage
	} from '#lib/shared/domain/constants.ts';
	import type { Client, Project, ProjectBusiness } from '#lib/shared/domain/types.ts';
	import { runOperation } from '#lib/shared/lib/run-operation.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Switch } from '#lib/shared/ui/primitives/switch/index.js';
	import { ChoiceSelect } from '#lib/shared/ui/choice-select/index.ts';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { toast } from 'svelte-sonner';

	let {
		project,
		clients,
		business
	}: { project: Project; clients: Client[]; business: ProjectBusiness } = $props();

	const NONE = '';
	let clientId = $state(untrack(() => business.clientId ?? NONE));
	let stage = $state<PipelineStage>(untrack(() => business.stage));
	let budget = $state(
		untrack(() => (business.budgetCents === null ? '' : String(business.budgetCents / 100)))
	);
	let busy = $state(false);

	const shareUrl = $derived(
		business.shareToken ? `${page.url.origin}/share/${business.shareToken}` : null
	);

	async function save(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		await runOperation(
			'set_project_business',
			{
				project: project.id,
				client: clientId === NONE ? null : clientId,
				stage,
				budgetCents: String(budget).trim() === '' ? null : Math.round(Number(budget) * 100)
			},
			{ success: 'Saved' }
		);
		busy = false;
	}

	async function share(enabled: boolean, rotate = false) {
		await runOperation('share_project', { project: project.id, enabled, rotate });
	}

	async function copy(text: string, done: string) {
		try {
			await navigator.clipboard.writeText(text);
			toast.success(done);
		} catch {
			toast.error('Copy is blocked by the browser');
		}
	}

	async function downloadBundle() {
		const outcome = await runOperation<{ markdown: string }>(
			'get_project_bundle',
			{ project: project.id },
			{ refresh: false }
		);
		if (!outcome.ok) return;
		const url = URL.createObjectURL(new Blob([outcome.result.markdown], { type: 'text/markdown' }));
		const link = document.createElement('a');
		link.href = url;
		link.download = `${project.key}-handover.md`;
		link.click();
		URL.revokeObjectURL(url);
	}

	async function copyDigest() {
		const outcome = await runOperation<{ markdown: string }>(
			'get_client_digest',
			{ project: project.id },
			{ refresh: false }
		);
		if (outcome.ok) await copy(outcome.result.markdown, 'Weekly update copied');
	}
</script>

<div class="space-y-6">
	<form class="grid gap-4 sm:grid-cols-3" onsubmit={save}>
		<Field label="Client" for="biz-client">
			<ChoiceSelect
				id="biz-client"
				bind:value={clientId}
				placeholder="No client"
				options={[
					{ value: NONE, label: 'No client' },
					...clients.map((c) => ({ value: c.id, label: c.name }))
				]}
			/>
		</Field>
		<Field label="Stage" for="biz-stage">
			<ChoiceSelect
				id="biz-stage"
				bind:value={stage}
				options={PIPELINE_STAGES.map((value) => ({ value, label: PIPELINE_LABELS[value] }))}
			/>
		</Field>
		<Field label="Budget" for="biz-budget" hint="In the client's currency; leave empty for none.">
			<Input id="biz-budget" type="number" min="0" step="0.01" bind:value={budget} />
		</Field>
		<div class="sm:col-span-3"><Button type="submit" disabled={busy}>Save</Button></div>
	</form>

	<div class="space-y-3 border-t pt-5">
		<div class="flex items-center justify-between gap-4">
			<div>
				<p class="text-sm font-medium">Client status page</p>
				<p class="text-sm text-muted-foreground">
					A read-only link with progress, what shipped this week and what you need from them. Anyone
					with the link can open it.
				</p>
			</div>
			<Switch checked={!!business.shareToken} onCheckedChange={(on) => share(on)} />
		</div>
		{#if shareUrl}
			<div class="flex flex-wrap items-center gap-2">
				<code class="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1.5 text-xs">{shareUrl}</code>
				<Button variant="outline" size="sm" onclick={() => copy(shareUrl, 'Link copied')}>
					<CopyIcon />Copy link
				</Button>
				<Button variant="ghost" size="sm" onclick={() => share(true, true)}>
					<RefreshCwIcon />New link
				</Button>
			</div>
		{/if}
		<p class="text-xs text-muted-foreground">
			The weekly update is built from the plan. Ask your agent to write it with save_client_digest
			and your copy will use that draft.
		</p>
		<div class="flex flex-wrap gap-2">
			<Button variant="outline" size="sm" onclick={copyDigest}
				><CopyIcon />Copy weekly update</Button
			>
			<Button variant="outline" size="sm" onclick={downloadBundle}>Download handover (.md)</Button>
		</div>
	</div>
</div>
