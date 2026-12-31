<script lang="ts">
import { onMount, tick } from 'svelte';
import { Camera, ChevronLeft, Images, Pencil } from '@lucide/svelte';
import PageActionBar from '$lib/components/app/PageActionBar.svelte';
import PageTitle from '$lib/components/app/PageTitle.svelte';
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
let picker = $state<MealPhotoPicker>();
let takeButton = $state<HTMLElement | null>(null);
let estimateButton = $state<HTMLElement | null>(null);
let cancelButton = $state<HTMLElement | null>(null);
const estimating = $derived(draft.estimation.running);
const locked = $derived(estimating || draft.photos.readingFiles);
const retrying = $derived(draft.estimation.problem && !draft.estimation.problem.needsKey);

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

<PageTitle title="Add a meal" {closeHref} />
<h2 bind:this={heading} tabindex="-1" class="sr-only">Photos and details</h2>

<fieldset class="min-w-0 space-y-5" disabled={locked}>
	<MealPhotoPicker
		bind:this={picker}
		bind:takeButton
		photos={draft.photos}
		actionsInBar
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

<PageActionBar contentClass="max-w-xl" mobileOnly={false}>
	{#if estimating}
		<div class="flex items-center gap-3">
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
		<div class="space-y-3">
			{#if draft.estimation.problem}<MealProblem {...draft.estimation.problem} />{/if}
			<BottomActionGroup>
				<BottomActionButton
					bind:ref={takeButton}
					tone={draft.hasSource || draft.meal ? 'neutral' : 'primary'}
					format="icon"
					aria-label="Take photo"
					disabled={locked || draft.photos.full}
					onclick={() => picker?.openCamera()}
				>
					<Camera class="size-5" aria-hidden="true" />
				</BottomActionButton>
				<BottomActionButton
					format="icon"
					aria-label="Gallery"
					disabled={locked || draft.photos.full}
					onclick={() => picker?.openGallery()}
				>
					<Images class="size-5" aria-hidden="true" />
				</BottomActionButton>
				{#if draft.meal}
					<BottomActionButton
						format="icon"
						aria-label="Back to meal"
						disabled={locked}
						onclick={() => draft.show('review')}
					>
						<ChevronLeft class="size-5" aria-hidden="true" />
					</BottomActionButton>
				{:else}
					<BottomActionButton
						format="icon"
						aria-label="Enter manually"
						disabled={locked}
						onclick={() => draft.enterManually()}
					>
						<Pencil class="size-5" aria-hidden="true" />
					</BottomActionButton>
				{/if}
				<BottomActionButton
					bind:ref={estimateButton}
					tone={draft.hasSource ? 'primary' : 'neutral'}
					class="px-2"
					disabled={!draft.hasSource || locked}
					onclick={requestEstimate}
				>
					{#if retrying}
						Try again
					{:else}
						Estimate <span class="ml-1 max-[22rem]:sr-only">{draft.estimated ? 'again' : 'meal'}</span>
					{/if}
				</BottomActionButton>
			</BottomActionGroup>
		</div>
	{/if}
</PageActionBar>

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
