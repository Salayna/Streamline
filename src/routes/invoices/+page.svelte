<script lang="ts">
	import { InvoicesPage } from '#lib/pages/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Invoices · Streamline</title></svelte:head>
<InvoicesPage invoices={data.invoices} clients={data.clients} projects={data.projects} />
