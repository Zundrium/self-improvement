<script lang="ts">
import { ChevronLeft, Pencil } from '@lucide/svelte';
import PageActionBar from '$lib/components/app/PageActionBar.svelte';
import { BottomActionButton, BottomActionGroup } from '$lib/components/ui/bottom-action-bar';
import MealTotals from '../../components/mealTotals.svelte';
import { clockTime, dateTimeLabel } from '../../draft';
import type { PageProps } from './$types';
import IngredientList from './components/ingredientList.svelte';
import PhotoCarousel from './components/photoCarousel.svelte';

let { data }: PageProps = $props();
const entry = $derived(data.entry);
/** Older entries can hold several meals, each with its own name and photos. */
const single = $derived(entry.meals.length < 2);
</script>

<svelte:head><title>{entry.name} · Self Improvement</title></svelte:head>

<main class="app-gutter mx-auto w-full max-w-2xl flex-1 space-y-6 pb-8">
	{#if single && entry.meals[0]?.photos.length}
		<PhotoCarousel photos={entry.meals[0].photos} />
	{/if}
	<header>
		<h2 class="text-2xl font-medium tracking-[-0.04em] wrap-anywhere">{entry.name}</h2>
		<p class="mt-1 text-sm text-(--text-muted)">
			{dateTimeLabel(entry.date, clockTime(new Date(entry.createdAt)))}
		</p>
	</header>
	<MealTotals ingredients={entry.meals.flatMap(({ ingredients }) => ingredients)} />
	{#each entry.meals as meal (meal.id)}
		<section class="space-y-4" aria-label={meal.name}>
			{#if !single}
				<h3 class="pt-4 text-lg font-medium wrap-anywhere">{meal.name}</h3>
				{#if meal.photos.length}<PhotoCarousel photos={meal.photos} />{/if}
			{/if}
			<IngredientList ingredients={meal.ingredients} />
		</section>
	{/each}
	{#if entry.notes}
		<section>
			<h3 class="text-sm font-medium">Notes</h3>
			<p class="mt-2 text-sm leading-6 whitespace-pre-line wrap-anywhere text-(--text-muted)">{entry.notes}</p>
		</section>
	{/if}
</main>

<PageActionBar contentClass="max-w-xl" mobileOnly={false}>
	<BottomActionGroup>
		<BottomActionButton href="/nutrition/log/{entry.date}" format="icon" aria-label="Back to food log">
			<ChevronLeft class="size-5" aria-hidden="true" />
		</BottomActionButton>
		<BottomActionButton href="/nutrition/entry/{entry.id}/edit" tone="primary">
			<Pencil class="mr-2 size-4" aria-hidden="true" /> Edit
		</BottomActionButton>
	</BottomActionGroup>
</PageActionBar>
