<script lang="ts">
import { onMount, tick } from 'svelte';
import { X } from '@lucide/svelte';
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
import { Button } from '$lib/components/ui/button';
import { Field, FieldLabel } from '$lib/components/ui/field';
import { Spinner } from '$lib/components/ui/spinner';
import { Textarea } from '$lib/components/ui/textarea';
import MealPhotoPicker from '../../components/mealPhotoPicker.svelte';
import MealProblem from '../../components/mealProblem.svelte';
import type { MealDraft } from '../meal-draft.svelte';

let { draft = $bindable(), closeHref }: { draft: MealDraft; closeHref: string } = $props();

/** The details are saved as the notes of the meal, which hold this many characters. */
const MAX_DETAILS_LENGTH = 500;
let confirmOpen = $state(false);
let heading = $state<HTMLElement | null>(null);
let estimateButton = $state<HTMLElement | null>(null);
let cancelButton = $state<HTMLElement | null>(null);
const estimating = $derived(draft.estimation.running);
const locked = $derived(estimating || draft.photos.readingFiles);

function requestEstimate() {
	if (draft.edited) confirmOpen = true;
	else void estimate();
}

async function estimate() {
	const finished = draft.estimate();
	await tick();
	cancelButton?.focus();
	await finished;
	await tick();
	estimateButton?.focus();
}

onMount(() => {
	if (!draft.meal) return;
	heading?.parentElement?.scrollIntoView();
	heading?.focus({ preventScroll: true });
});
</script>

<header class="flex items-center justify-between gap-3">
	<h2 bind:this={heading} tabindex="-1" class="text-2xl font-medium tracking-[-0.04em] outline-none">
		Add a meal
	</h2>
	<Button href={closeHref} profile="plain" size="small" format="icon" aria-label="Close">
		<X class="size-5" aria-hidden="true" />
	</Button>
</header>

<fieldset class="mt-4 min-w-0 space-y-5" disabled={locked}>
	<MealPhotoPicker
		photos={draft.photos}
		highlighted={!draft.hasSource && !draft.meal}
		tip="Tip: a photo of the package label improves the estimate."
	/>

	<Field>
		<FieldLabel for="meal-details">Add details (optional)</FieldLabel>
		<Textarea
			id="meal-details"
			class="text-base"
			bind:value={draft.details}
			maxlength={MAX_DETAILS_LENGTH}
			rows={2}
			placeholder="e.g. 200 g, half the pack"
		/>
	</Field>
</fieldset>

<div class="mt-5 space-y-3">
	{#if estimating}
		<div class="flex items-center gap-3 rounded-3xl bg-(--text)/5 py-3 pr-3 pl-4">
			<Spinner class="shrink-0" aria-hidden="true" />
			<div class="min-w-0 flex-1 text-sm">
				<p class="font-medium">Estimating your meal…</p>
				<p class="text-(--text-muted)">This can take a minute.</p>
			</div>
			<Button bind:ref={cancelButton} profile="plain" size="small" onclick={() => draft.cancelRequest()}>
				Cancel
			</Button>
		</div>
	{:else}
		{#if draft.estimation.problem}<MealProblem {...draft.estimation.problem} />{/if}
		<Button
			bind:ref={estimateButton}
			profile={draft.hasSource ? 'highlighted' : 'plain'}
			size="large"
			class="w-full"
			disabled={!draft.hasSource || locked}
			onclick={requestEstimate}
		>
			{#if draft.estimation.problem && !draft.estimation.problem.needsKey}Try again{:else if draft.estimated}Estimate again{:else}Estimate meal{/if}
		</Button>
		{#if draft.meal}
			<Button profile="plain" size="medium" class="w-full" disabled={locked} onclick={() => draft.show('review')}>
				Back to meal
			</Button>
		{:else}
			<Button profile="text" size="medium" class="w-full" disabled={locked} onclick={() => draft.enterManually()}>
				Enter manually
			</Button>
		{/if}
	{/if}
</div>

<AlertDialog bind:open={confirmOpen}>
	<AlertDialogContent>
		<AlertDialogHeader>
			<AlertDialogTitle>Replace your changes?</AlertDialogTitle>
			<AlertDialogDescription>
				A new estimate replaces the name and ingredients you changed. To keep them, go back to the
				meal and describe what is not right.
			</AlertDialogDescription>
		</AlertDialogHeader>
		<AlertDialogFooter>
			<AlertDialogCancel size="medium">Keep my changes</AlertDialogCancel>
			<AlertDialogAction
				size="medium"
				onclick={() => {
					confirmOpen = false;
					void estimate();
				}}>Estimate again</AlertDialogAction
			>
		</AlertDialogFooter>
	</AlertDialogContent>
</AlertDialog>
