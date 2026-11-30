<script lang="ts">
	import { HomePage } from '#lib/pages/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Projects · Streamline</title></svelte:head>
<HomePage
	projects={data.projects}
	activity={data.activity}
	inbox={data.inbox}
	waiting={data.waiting}
	focus={data.focus}
	suggestions={data.suggestions}
	awaiting={data.awaiting}
	stages={data.stages}
	name={data.profile?.name ?? null}
/>
