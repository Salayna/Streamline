<script lang="ts">
	import FileSpreadsheetIcon from '@lucide/svelte/icons/file-spreadsheet';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { Invoice } from '#lib/shared/domain/types.ts';
	import { runOperation } from '#lib/shared/lib/run-operation.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';

	let { epic }: { epic: string } = $props();
	let busy = $state(false);

	async function quote() {
		busy = true;
		const outcome = await runOperation<Invoice>(
			'create_quote_from_epic',
			{ epic },
			{ refresh: false }
		);
		busy = false;
		if (outcome.ok) await goto(resolve('/invoices/[id]', { id: outcome.result.id }));
	}
</script>

<Button variant="outline" size="sm" disabled={busy} onclick={quote}>
	<FileSpreadsheetIcon />Quote this epic
</Button>
