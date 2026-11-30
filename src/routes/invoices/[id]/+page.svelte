<script lang="ts">
	import { InvoicePage } from '#lib/pages/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>{data.invoice.number} · Streamline</title></svelte:head>
<InvoicePage invoice={data.invoice} />
