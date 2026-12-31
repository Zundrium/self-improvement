<script lang="ts">
import { onDestroy, untrack } from 'svelte';
import { Trash2, X } from '@lucide/svelte';
import { afterNavigate, goto } from '$app/navigation';
import { resolve } from '$app/paths';
import type { NutritionEntry } from '$lib/api-types';
import PageActionBar from '$lib/components/app/PageActionBar.svelte';
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle
} from '$lib/components/ui/alert-dialog';
import { BottomActionButton, BottomActionGroup } from '$lib/components/ui/bottom-action-bar';
import { Button } from '$lib/components/ui/button';
import { Field, FieldLabel } from '$lib/components/ui/field';
import { Input } from '$lib/components/ui/input';
import { Spinner } from '$lib/components/ui/spinner';
import { Textarea } from '$lib/components/ui/textarea';
import { toast } from '$lib/components/ui/toast';
import { guardUnsavedNavigation } from '$lib/forms/unsaved-navigation.svelte';
import MealCorrection from '../../../../components/mealCorrection.svelte';
import MealDateTime from '../../../../components/mealDateTime.svelte';
import MealEditor from '../../../../components/mealEditor.svelte';
import MealPhotoPicker from '../../../../components/mealPhotoPicker.svelte';
import MealProblem from '../../../../components/mealProblem.svelte';
import { EntryEdit } from '../entry-edit.svelte';

let { entry }: { entry: NutritionEntry } = $props();
const edit = new EntryEdit(untrack(() => entry));
let deleteOpen = $state(false);
let openedFromView = false;
let left = false;

guardUnsavedNavigation(() => edit.dirty);
afterNavigate(({ from }) => (openedFromView = from?.route.id === '/nutrition/entry/[entryId]'));

async function save() {
	if (!(await edit.save())) return;
	toast.success('Meal updated.');
	if (!left) await showMeal();
}

/** Going back keeps a single copy of the meal in the history of Android Back. */
async function showMeal() {
	if (openedFromView) return history.back();
	await openPage(resolve('/nutrition/entry/[entryId]', { entryId: edit.id }));
}

async function deleteEntry() {
	deleteOpen = false;
	if (!(await edit.delete())) return;
	toast.success('Meal deleted.');
	if (!left) await showLog();
}

function showLog() {
	return openPage(resolve('/nutrition/log/[date]', { date: entry.date }));
}

async function openPage(href: string) {
	edit.problem = '';
	try {
		await goto(href, { replaceState: true });
	} catch {
		edit.problem = 'Your change is saved, but the next page did not open. Try again.';
	}
}

onDestroy(() => {
	left = true;
	edit.dispose();
});
</script>

<svelte:document onvisibilitychange={() => document.hidden && edit.suspend()} />

<main class="app-gutter mx-auto w-full max-w-2xl flex-1 pb-8">
	<p class="sr-only" role="status">{edit.announcement}</p>
	<header class="flex items-center justify-between gap-3">
		<h2 class="text-2xl font-medium tracking-[-0.04em]">Edit meal</h2>
		<Button profile="plain" size="small" format="icon" aria-label="Cancel" onclick={showMeal}>
			<X class="size-5" aria-hidden="true" />
		</Button>
	</header>

	{#if !edit.single}
		<fieldset class="mt-4 min-w-0" disabled={!edit.idle}>
			<Field>
				<FieldLabel for="entry-name">Name in the log</FieldLabel>
				<Input id="entry-name" class="h-12 text-base" bind:value={edit.name} maxlength={120} />
			</Field>
		</fieldset>
	{/if}

	{#each edit.meals as mealEdit, index (mealEdit.meal.id)}
		<section class={edit.single ? 'mt-4' : 'mt-10'} aria-label={edit.single ? undefined : `Meal ${index + 1}`}>
			<fieldset class="min-w-0 space-y-5" disabled={!edit.idle}>
				{#if !edit.single}
					<div class="flex items-center justify-between gap-3">
						<h3 class="text-lg font-medium">Meal {index + 1}</h3>
						<Button
							profile="plain"
							tone="destructive"
							size="small"
							aria-label={`Remove meal ${index + 1}`}
							onclick={() => edit.removeMeal(mealEdit)}
						>
							<Trash2 class="mr-2 size-4" aria-hidden="true" /> Remove
						</Button>
					</div>
				{/if}
				<MealPhotoPicker photos={mealEdit.photos} />
				<MealEditor bind:meal={mealEdit.meal} />
			</fieldset>
			{#if edit.canRefine(mealEdit)}
				<div class="mt-8">
					<MealCorrection
						bind:value={mealEdit.refinement.correction}
						busy={mealEdit.refinement.request.running}
						reply={mealEdit.refinement.reply}
						problem={mealEdit.refinement.request.problem}
						onsubmit={() => edit.refine(mealEdit)}
						oncancel={() => mealEdit.refinement.request.cancel()}
					/>
				</div>
			{/if}
		</section>
	{/each}

	<fieldset class="mt-8 min-w-0 space-y-5" disabled={!edit.idle}>
		<Field>
			<FieldLabel for="entry-notes">Notes</FieldLabel>
			<Textarea
				id="entry-notes"
				class="text-base"
				bind:value={edit.notes}
				maxlength={500}
				rows={2}
				placeholder="Optional"
			/>
		</Field>
		<MealDateTime bind:date={edit.date} bind:time={edit.time} />
	</fieldset>
</main>

<PageActionBar contentClass="max-w-xl" mobileOnly={false}>
	<div class="space-y-3">
		{#if edit.problem}<MealProblem message={edit.problem} />{/if}
		<BottomActionGroup>
			{#if edit.activity === 'saved'}
				<BottomActionButton tone="primary" onclick={showMeal}>View meal</BottomActionButton>
			{:else if edit.activity === 'deleted'}
				<BottomActionButton tone="primary" onclick={showLog}>Open food log</BottomActionButton>
			{:else}
				<BottomActionButton
					tone="destructive"
					expand={false}
					disabled={!edit.idle}
					onclick={() => (deleteOpen = true)}
				>
					<Trash2 class="mr-2 size-4" aria-hidden="true" /> Delete
				</BottomActionButton>
				<BottomActionButton tone="primary" disabled={!edit.idle || !edit.changed} onclick={save}>
					{#if edit.activity === 'saving'}
						<Spinner class="mr-2 size-4" aria-hidden="true" /> Saving…
					{:else}
						Save
					{/if}
				</BottomActionButton>
			{/if}
		</BottomActionGroup>
	</div>
</PageActionBar>

<AlertDialog bind:open={deleteOpen}>
	<AlertDialogContent>
		<AlertDialogHeader>
			<AlertDialogTitle>Delete this meal?</AlertDialogTitle>
			<AlertDialogDescription>
				This removes its photos, nutrition estimate and ingredients. This cannot be undone.
			</AlertDialogDescription>
		</AlertDialogHeader>
		<AlertDialogFooter>
			<AlertDialogCancel size="medium">Cancel</AlertDialogCancel>
			<AlertDialogAction size="medium" profile="plain" tone="destructive" onclick={deleteEntry}>
				Delete meal
			</AlertDialogAction>
		</AlertDialogFooter>
	</AlertDialogContent>
</AlertDialog>
