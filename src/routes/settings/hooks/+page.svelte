<script lang="ts">
	import { HooksManager } from '#lib/features/hooks/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Webhooks · Streamline</title></svelte:head>
<HooksManager hooks={data.hooks} />
