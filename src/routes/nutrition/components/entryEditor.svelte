<script lang="ts">
import {
	Droplet,
	Drumstick,
	Image,
	MessageCircle,
	Plus,
	Send,
	Trash2,
	Wheat
} from '@lucide/svelte';
import MetricStat from '$lib/components/metrics/MetricStat.svelte';
import { Alert, AlertDescription } from '$lib/components/ui/alert';
import { Badge } from '$lib/components/ui/badge';
import { Button } from '$lib/components/ui/button';
import { Card } from '$lib/components/ui/card';
import { Field, FieldLabel } from '$lib/components/ui/field';
import { Input } from '$lib/components/ui/input';
import { Spinner } from '$lib/components/ui/spinner';
import { Textarea } from '$lib/components/ui/textarea';
import { refineMealEstimate } from '../ai/meal-analysis';
import { onDestroy } from 'svelte';
import { RequestLifetime, requestError } from '../workflow';
import { type EditableMeal, newMeal, totalIngredients } from '../draft';
import MealIngredients from './mealIngredients.svelte';

type RevisionMessage = { role: 'user' | 'assistant'; text: string };

type Props = {
	date?: string;
	time?: string;
	name?: string;
	notes?: string;
	meals?: EditableMeal[];
	error?: string;
};

let {
	date = $bindable(''),
	time = $bindable(''),
	name = $bindable(''),
	notes = $bindable(''),
	meals = $bindable<EditableMeal[]>([]),
	error = ''
}: Props = $props();

let revisionDrafts = $state<Record<string, string>>({});
let revisionMessages = $state<Record<string, RevisionMessage[]>>({});
let revisionErrors = $state<Record<string, string>>({});
let refining = $state<Record<string, boolean>>({});
const refinementRequests = new Map<string, RequestLifetime>();

const mealsJson = $derived(JSON.stringify(meals));
const totals = $derived(totalIngredients(meals.flatMap(({ ingredients }) => ingredients)));

async function refineMeal(mealId: string) {
	const correction = (revisionDrafts[mealId] ?? '').trim();
	const currentMeal = meals.find((meal) => meal.id === mealId);
	if (!currentMeal || correction.length < 2 || refining[mealId]) return;

	refining = { ...refining, [mealId]: true };
	revisionErrors = { ...revisionErrors, [mealId]: '' };
	const lifetime = refinementRequests.get(mealId) ?? new RequestLifetime();
	refinementRequests.set(mealId, lifetime);
	const request = lifetime.begin();
	try {
		const revision = await refineMealEstimate(
			{ photos: currentMeal.photos.map((photo) => photo.imageDataUrl), description: '' },
			{ mealName: currentMeal.name, ingredients: currentMeal.ingredients },
			correction,
			request.signal
		);
		if (!lifetime.isCurrent(request.id)) return;
		const previousName = currentMeal.name;
		meals = meals.map((meal) =>
			meal.id === mealId
				? {
						...meal,
						name: revision.mealName,
						ingredients: revision.ingredients.map((item) => ({
							id: crypto.randomUUID(),
							...item
						}))
					}
				: meal
		);
		if (meals.length === 1 && name === previousName) name = revision.mealName;
		revisionMessages = {
			...revisionMessages,
			[mealId]: [
				...(revisionMessages[mealId] ?? []),
				{ role: 'user', text: correction },
				{ role: 'assistant', text: revision.reply }
			]
		};
		revisionDrafts = { ...revisionDrafts, [mealId]: '' };
	} catch (cause) {
		if (!lifetime.isCurrent(request.id)) return;
		revisionErrors = {
			...revisionErrors,
			[mealId]: requestError(cause, 'Could not update the estimate.')
		};
	} finally {
		request.finish();
		if (lifetime.isCurrent(request.id)) refining = { ...refining, [mealId]: false };
	}
}

onDestroy(() => refinementRequests.forEach((request) => request.cancel()));

function addMeal() {
	meals = [...meals, newMeal('Meal')];
}

function removeMeal(mealId: string) {
	meals = meals.filter((meal) => meal.id !== mealId);
}
</script>

<input type="hidden" name="meals" value={mealsJson} />

<div class="space-y-5">
	{#if error}<Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>{/if}

	<div class="space-y-6 py-2">
		<div class="text-center">
			<strong class="block text-5xl font-medium tracking-[-0.07em] tabular-nums sm:text-6xl"
				>{Math.round(totals.calories)}</strong
			>
			<span class="mt-1 block text-sm text-(--text-muted)">kcal</span>
		</div>
		<div class="mx-auto grid w-full max-w-lg grid-cols-3 items-center">
			<MetricStat
				icon={Drumstick}
				value={`${totals.proteinG.toFixed(1)}g`}
				label="protein"
				iconClass="text-chart-2"
				boxed={false}
			/>
			<MetricStat
				icon={Wheat}
				value={`${totals.carbsG.toFixed(1)}g`}
				label="carbs"
				iconClass="text-chart-1"
				boxed={false}
			/>
			<MetricStat
				icon={Droplet}
				value={`${totals.fatG.toFixed(1)}g`}
				label="fat"
				iconClass="text-chart-3"
				boxed={false}
			/>
		</div>
		<div class="mx-auto grid w-full max-w-xl grid-cols-2 gap-3">
			<Field>
				<FieldLabel for="date">Date</FieldLabel>
				<Input id="date" name="date" type="date" bind:value={date} required />
			</Field>
			<Field>
				<FieldLabel for="time">Time</FieldLabel>
				<Input id="time" name="time" type="time" bind:value={time} required />
			</Field>
		</div>
		<Field class="mx-auto w-full max-w-xl">
			<FieldLabel for="entry-name">Log name</FieldLabel>
			<Input id="entry-name" name="name" bind:value={name} maxlength={120} required />
		</Field>
		<Field class="mx-auto w-full max-w-xl">
			<FieldLabel for="entry-notes">Notes</FieldLabel>
			<Textarea id="entry-notes" name="notes" bind:value={notes} maxlength={500} rows={3} />
		</Field>
	</div>

	<section class="space-y-3">
		<div class="flex items-center justify-between px-1">
			<h2 class="text-lg font-medium">Meals</h2>
			<Button type="button" profile="plain" size="small" onclick={addMeal}
				><Plus class="mr-1.5 size-4" /> Add meal</Button
			>
		</div>
		{#each meals as meal, mealIndex (meal.id)}
			{@const mealTotals = totalIngredients(meal.ingredients)}
			<div class="space-y-5 py-3 sm:py-4">
				<div class="flex gap-4">
					{#if meal.photos.length}
						<img
							src={meal.photos[0].imageDataUrl}
							alt=""
							class="size-20 shrink-0 rounded-3xl object-cover sm:size-24"
						/>
					{:else}
						<span
							class="flex size-20 shrink-0 items-center justify-center rounded-3xl bg-(--text)/5 sm:size-24"
							><Image class="size-6 text-(--text-muted)" /></span
						>
					{/if}
					<div class="min-w-0 flex-1 space-y-3">
						<div class="flex gap-2">
							<Input
								bind:value={meal.name}
								aria-label={`Meal ${mealIndex + 1} name`}
								placeholder={`Meal ${mealIndex + 1}`}
							/><Button
								type="button"
								profile="plain" tone="destructive"
								size="medium" format="icon"
								onclick={() => removeMeal(meal.id)}
								aria-label="Remove meal"><Trash2 class="size-4" /></Button
							>
						</div>
						<div class="flex flex-wrap gap-1.5">
							<Badge>{Math.round(mealTotals.calories)} kcal</Badge><Badge
								>{mealTotals.proteinG.toFixed(1)}g P</Badge
							><Badge>{mealTotals.carbsG.toFixed(1)}g C</Badge><Badge
								>{mealTotals.fatG.toFixed(1)}g F</Badge
							>
						</div>
					</div>
				</div>
				{#if meal.photos.length}
					<Card class="gap-4">
						<div class="flex gap-3">
							<span
								class="flex size-9 shrink-0 items-center justify-center rounded-full bg-(--text) text-(--bg)"
								><MessageCircle class="size-4" /></span
							>
							<div>
								<h3 class="font-medium">Correct this estimate with AI</h3>
								<p class="mt-0.5 text-sm leading-5 text-(--text)/52">
									Tell us what was wrong or missing. Each message updates the current ingredients,
									so you can keep refining the meal.
								</p>
							</div>
						</div>

						{#if (revisionMessages[meal.id] ?? []).length > 0}
							<div class="space-y-2" aria-live="polite">
								{#each revisionMessages[meal.id] ?? [] as message, messageIndex (messageIndex)}
									<div class="flex {message.role === 'user' ? 'justify-end' : 'justify-start'}">
										<p
											class="max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-5 {message.role ===
											'user'
												? 'bg-(--text) text-(--bg)'
												: 'bg-(--text)/5 text-(--text)/72'}"
										>
											{message.text}
										</p>
									</div>
								{/each}
							</div>
						{/if}

						<Field>
							<FieldLabel for="meal-correction-{meal.id}">What should change?</FieldLabel>
							<Textarea
								id="meal-correction-{meal.id}"
								bind:value={revisionDrafts[meal.id]}
								maxlength={500}
								rows={3}
								placeholder="e.g. It was 200 g Greek yoghurt with 10% fat, not plain yoghurt"
								disabled={refining[meal.id]}
							/>
						</Field>
						{#if revisionErrors[meal.id]}
							<Alert variant="destructive"
								><AlertDescription>{revisionErrors[meal.id]}</AlertDescription></Alert
							>
						{/if}
						<div class="flex justify-end">
							<Button profile="highlighted" size="medium"
								type="button"
								onclick={() => refineMeal(meal.id)}
								disabled={(revisionDrafts[meal.id] ?? '').trim().length < 2 || refining[meal.id]}
							>
								{#if refining[meal.id]}<Spinner class="mr-2 size-4" /> Updating…{:else}Apply
									correction <Send class="ml-2 size-4" />{/if}
							</Button>
						</div>
					</Card>
				{/if}

				<MealIngredients bind:ingredients={meal.ingredients} />
			</div>
			{#if mealIndex < meals.length - 1}<div class="h-4"></div>{/if}
		{/each}
	</section>
</div>
