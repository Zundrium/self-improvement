<script lang="ts">
import PageActionBar from '$lib/components/app/PageActionBar.svelte';
import { Form } from '$lib/components/ui/form';
import { APP_RESOURCES, refreshAppData } from '$lib/app/resources';
import { untrack } from 'svelte';
import { toast } from '$lib/components/ui/toast';
import { apiRequest } from '$lib/api';
import type { StepsSettingsData } from '$lib/api-types';
import SettingsSaveBar from '$lib/components/forms/SettingsSaveBar.svelte';
import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
import { Field, FieldDescription, FieldLabel } from '$lib/components/ui/field';
import { Input } from '$lib/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger } from '$lib/components/ui/select';
import { sameDraft, submittedSnapshot } from '$lib/forms/draft';
import { guardUnsavedNavigation } from '$lib/forms/unsaved-navigation.svelte';

// Select values are strings, so an empty one stands for the automatic source.
const AUTOMATIC = '';

let { settings }: { settings: StepsSettingsData } = $props();
let dailyGoal = $state(untrack(() => settings.dailyGoal));
let source = $state(untrack(() => settings.sourceId ?? AUTOMATIC));
let saving = $state(false);
let saved = $state(untrack(() => ({ dailyGoal: settings.dailyGoal, sourceId: settings.sourceId })));
const current = $derived({ dailyGoal: Number(dailyGoal), sourceId: source || null });
const dirty = $derived(!sameDraft(current, saved));
const sourceLabel = $derived(settings.sources.find(({ id }) => id === source)?.name ?? 'Automatic');
guardUnsavedNavigation(() => dirty && !saving);
$effect(() => {
	const incoming = { dailyGoal: settings.dailyGoal, sourceId: settings.sourceId };
	if (!dirty && !saving && !sameDraft(incoming, saved)) {
		saved = incoming;
		dailyGoal = incoming.dailyGoal;
		source = incoming.sourceId ?? AUTOMATIC;
	}
});

async function saveSettings(event: SubmitEvent) {
	event.preventDefault();
	if (saving) return;
	saving = true;
	const submitted = submittedSnapshot(current);
	try {
		await apiRequest<StepsSettingsData>('/api/app/steps/settings', {
			method: 'PATCH',
			body: JSON.stringify(submitted)
		});
		saved = submitted;
		toast.success('Steps settings updated.');
		await refreshAppData(APP_RESOURCES.bootstrap).catch(() =>
			toast.error('Saved, but could not refresh the page.')
		);
	} catch (cause) {
		toast.error(cause instanceof Error ? cause.message : 'Could not update steps settings.');
	} finally {
		saving = false;
	}
}
</script>

<Form id="steps-settings" class="space-y-5" onsubmit={saveSettings}>
	<Card>
		<CardHeader><CardTitle>Daily goal</CardTitle></CardHeader>
		<CardContent>
			<Field class="flex-row items-center justify-between gap-4">
				<FieldLabel for="daily-goal">Steps per day</FieldLabel>
				<Input
					id="daily-goal"
					class="w-28 text-right tabular-nums"
					type="number"
					min={1000}
					max={100000}
					bind:value={dailyGoal}
					required
				/>
			</Field>
		</CardContent>
	</Card>

	<Card>
		<CardHeader><CardTitle>Step source</CardTitle></CardHeader>
		<CardContent>
			<Field>
				<FieldLabel for="step-source">Count steps from</FieldLabel>
				<Select type="single" bind:value={source}>
					<SelectTrigger id="step-source" class="w-full min-w-0">
						<span class="truncate">{sourceLabel}</span>
					</SelectTrigger>
					<SelectContent class="w-(--bits-select-anchor-width)">
						<SelectItem value={AUTOMATIC}>Automatic</SelectItem>
						{#each settings.sources as option (option.id)}
							<SelectItem value={option.id}>
								<span class="block whitespace-normal wrap-anywhere">{option.name}</span>
							</SelectItem>
						{/each}
					</SelectContent>
				</Select>
				<FieldDescription>
					Sources are never added together. Automatic uses the source with the most steps each day.
					Days without data from a chosen source also use Automatic.
				</FieldDescription>
			</Field>
		</CardContent>
	</Card>
</Form>

<PageActionBar mobileOnly={false}>
<SettingsSaveBar form="steps-settings" {saving} {dirty} backHref="/steps" />
</PageActionBar>
