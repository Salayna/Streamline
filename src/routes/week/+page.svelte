<script lang="ts">
	import { WeekPage } from '#lib/pages/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Week · Streamline</title></svelte:head>
<WeekPage week={data.week} />
