<script lang="ts">
	import { untrack } from 'svelte';
	import type {
		AppNotification,
		DailyBrief,
		NotificationSettings,
		NotificationStatus
	} from '#lib/shared/domain/types.ts';
	import { relativeTime } from '#lib/shared/lib/format.ts';
	import { runOperation } from '#lib/shared/lib/run-operation.ts';
	import { Section } from '#lib/shared/ui/section/index.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Switch } from '#lib/shared/ui/primitives/switch/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';

	let {
		settings,
		status,
		recent,
		today
	}: {
		settings: NotificationSettings;
		status: NotificationStatus;
		recent: AppNotification[];
		today: DailyBrief | null;
	} = $props();

	let quietStart = $state(untrack(() => settings.quietStart));
	let quietEnd = $state(untrack(() => settings.quietEnd));
	let timezone = $state(untrack(() => settings.timezone));
	let morningTime = $state(untrack(() => settings.morningTime));
	let eveningTime = $state(untrack(() => settings.eveningTime));
	let busy = $state(false);

	const save = (changes: Record<string, unknown>, success = 'Saved') =>
		runOperation('set_notification_settings', changes, { success });

	async function saveTimes(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		await save({ morningTime, eveningTime });
		busy = false;
	}

	async function saveQuiet(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		await save({ quietStart, quietEnd, timezone });
		busy = false;
	}
</script>

<div class="max-w-3xl space-y-10">
	<Section title="Phone">
		<div class="space-y-2 rounded-xl border bg-card p-5 text-[13px]">
			<p>
				Apple push:
				<span
					class={status.pushConfigured ? 'font-medium text-success' : 'font-medium text-warning'}
				>
					{status.pushConfigured ? 'configured' : 'not configured'}
				</span>
				· {status.devices}
				{status.devices === 1 ? 'phone' : 'phones'} registered
			</p>
			{#if !status.pushConfigured}
				<p class="text-muted-foreground">
					Set PM_APNS_KEY_PATH (or PM_APNS_KEY), PM_APNS_KEY_ID and PM_APNS_TEAM_ID on the server,
					from an APNs key in your Apple developer account, then restart it. Notifications are still
					kept here.
				</p>
			{/if}
			<Button
				variant="outline"
				size="sm"
				onclick={() => runOperation('send_test_notification', {}, { success: 'Test sent' })}
			>
				Send a test
			</Button>
		</div>
	</Section>

	<Section title="Triggers">
		<div class="divide-y rounded-xl border bg-card">
			<div class="flex items-center justify-between gap-4 p-5">
				<div>
					<p class="text-sm font-medium">Needs you</p>
					<p class="text-sm text-muted-foreground">
						An agent blocks a task on you, or asks or replies on a question thread.
					</p>
				</div>
				<Switch checked={settings.needsYou} onCheckedChange={(on) => save({ needsYou: on })} />
			</div>
			<div class="flex items-center justify-between gap-4 p-5">
				<div>
					<p class="text-sm font-medium">Time to log</p>
					<p class="text-sm text-muted-foreground">
						An agent worked on a task, went quiet for 15 minutes, and you have not logged the time.
					</p>
				</div>
				<Switch checked={settings.timeToLog} onCheckedChange={(on) => save({ timeToLog: on })} />
			</div>
		</div>
	</Section>

	<Section title="Daily briefs">
		<div class="space-y-4 rounded-xl border bg-card p-5">
			<p class="text-sm text-muted-foreground">
				Built from your own data, no outside service. An agent can write a richer one with
				save_brief; it replaces the built one.
			</p>
			<form class="space-y-4" onsubmit={saveTimes}>
				<div class="flex items-center justify-between gap-4">
					<div>
						<p class="text-sm font-medium">Morning brief</p>
						<p class="text-sm text-muted-foreground">What needs you, what waits, where to start.</p>
					</div>
					<div class="flex items-center gap-3">
						<Input
							class="w-28"
							type="time"
							bind:value={morningTime}
							aria-label="Morning brief time"
						/>
						<Switch
							checked={settings.morningBrief}
							onCheckedChange={(on) => save({ morningBrief: on })}
						/>
					</div>
				</div>
				<div class="flex items-center justify-between gap-4">
					<div>
						<p class="text-sm font-medium">Evening wrap-up</p>
						<p class="text-sm text-muted-foreground">What got done, what to log, tomorrow.</p>
					</div>
					<div class="flex items-center gap-3">
						<Input
							class="w-28"
							type="time"
							bind:value={eveningTime}
							aria-label="Evening wrap-up time"
						/>
						<Switch
							checked={settings.eveningWrap}
							onCheckedChange={(on) => save({ eveningWrap: on })}
						/>
					</div>
				</div>
				<div class="flex flex-wrap gap-2">
					<Button type="submit" size="sm" disabled={busy}>Save times</Button>
					<Button
						type="button"
						variant="outline"
						size="sm"
						onclick={() =>
							runOperation(
								'send_brief_now',
								{ kind: 'morning' },
								{ success: 'Morning brief sent' }
							)}
					>
						Send morning brief now
					</Button>
					<Button
						type="button"
						variant="outline"
						size="sm"
						onclick={() =>
							runOperation(
								'send_brief_now',
								{ kind: 'evening' },
								{ success: 'Evening wrap-up sent' }
							)}
					>
						Send evening wrap-up now
					</Button>
				</div>
			</form>
			{#if today}
				<div class="space-y-1 border-t pt-4">
					<p class="text-xs text-muted-foreground">
						Today's {today.kind} brief · {today.source === 'agent'
							? `written by ${today.draftedBy}`
							: 'built from your data'}
					</p>
					<p class="text-sm font-medium">{today.title}</p>
					<p class="text-[13px] whitespace-pre-line">{today.markdown}</p>
				</div>
			{/if}
		</div>
	</Section>

	<Section title="Quiet hours">
		<form class="space-y-4 rounded-xl border bg-card p-5" onsubmit={saveQuiet}>
			<div class="flex items-center justify-between gap-4">
				<p class="text-sm text-muted-foreground">
					During quiet hours notifications are kept here but not pushed to your phone.
				</p>
				<Switch
					checked={settings.quietEnabled}
					onCheckedChange={(on) => save({ quietEnabled: on })}
				/>
			</div>
			<div class="grid gap-3 sm:grid-cols-3">
				<Field label="From" for="quiet-start"
					><Input id="quiet-start" type="time" bind:value={quietStart} /></Field
				>
				<Field label="Until" for="quiet-end"
					><Input id="quiet-end" type="time" bind:value={quietEnd} /></Field
				>
				<Field label="Time zone" for="quiet-tz"><Input id="quiet-tz" bind:value={timezone} /></Field
				>
			</div>
			<Button type="submit" size="sm" disabled={busy}>Save</Button>
		</form>
	</Section>

	<Section title="Recent">
		{#if recent.length === 0}
			<p class="text-sm text-muted-foreground">Nothing yet.</p>
		{:else}
			<ul class="divide-y divide-border border-y text-[13px]">
				{#each recent as item (item.id)}
					<li class="flex items-baseline gap-3 px-2 py-2">
						<span class="w-28 shrink-0 text-xs text-muted-foreground"
							>{item.kind.replace('_', ' ')}</span
						>
						<span class="min-w-0 flex-1">
							<span class="block truncate font-medium">{item.title}</span>
							<span class="block truncate text-muted-foreground">{item.body}</span>
						</span>
						<span class="shrink-0 text-xs text-muted-foreground">
							{item.pushStatus} · {relativeTime(item.createdAt)}
						</span>
					</li>
				{/each}
			</ul>
		{/if}
	</Section>
</div>
