<script lang="ts">
	import { ClientsPage } from '#lib/pages/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Clients · Briefline</title></svelte:head>
<ClientsPage clients={data.clients} projects={data.projects} business={data.business} />
