<script lang="ts">
	import { NotificationSettingsForm } from '#lib/features/notification-settings/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Notifications · Streamline</title></svelte:head>
<NotificationSettingsForm
	settings={data.settings}
	status={data.status}
	recent={data.recent}
	today={data.today}
/>
