<script lang="ts">
import { onDestroy, untrack } from 'svelte';
import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { toast } from '$lib/components/ui/toast';
import { guardUnsavedNavigation } from '$lib/forms/unsaved-navigation.svelte';
import type { PageProps } from './$types';
import ComposeMeal from './components/composeMeal.svelte';
import ReviewMeal from './components/reviewMeal.svelte';
import { MealDraft } from './meal-draft.svelte';

let { data }: PageProps = $props();
let draft = $state.raw(new MealDraft(untrack(() => data.date)));
const closeHref = $derived(`/nutrition/log/${data.date}`);
let openLogError = $state('');
let left = false;

guardUnsavedNavigation(() => draft.dirty);

async function save() {
	if (!(await draft.save())) return;
	toast.success('Meal added to your log');
	if (!left) await openLog();
}

async function openLog() {
	openLogError = '';
	try {
		await goto(resolve('/nutrition/log/[date]', { date: draft.date }));
	} catch {
		openLogError = 'Meal saved, but the food log did not open. Try again.';
	}
}

onDestroy(() => {
	left = true;
	draft.dispose();
});
</script>

<svelte:head><title>Add a meal · Self Improvement</title></svelte:head>

<svelte:document onvisibilitychange={() => document.hidden && draft.suspend()} />

<main class="app-gutter mx-auto w-full max-w-2xl flex-1 pb-8">
	<p class="sr-only" role="status">{draft.announcement}</p>
	{#if draft.view === 'review'}
		<ReviewMeal bind:draft {closeHref} {openLogError} onsave={save} onopenlog={openLog} />
	{:else}
		<ComposeMeal bind:draft {closeHref} />
	{/if}
</main>
