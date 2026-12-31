<script lang="ts">
import { onMount, tick } from 'svelte';
import { Camera, Images, Plus, X } from '@lucide/svelte';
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
import { Dialog, DialogContent, DialogTitle } from '$lib/components/ui/dialog';
import { Field, FieldLabel } from '$lib/components/ui/field';
import { Input } from '$lib/components/ui/input';
import { Pressable } from '$lib/components/ui/pressable';
import { Spinner } from '$lib/components/ui/spinner';
import { Textarea } from '$lib/components/ui/textarea';
import { MAX_MEAL_PHOTOS } from '$lib/local/nutrition/model';
import MealPhotos from '../../components/mealPhotos.svelte';
import MealProblem from '../../components/mealProblem.svelte';
import type { MealDraft } from '../meal-draft.svelte';
import CameraView from './cameraView.svelte';

let { draft = $bindable(), closeHref }: { draft: MealDraft; closeHref: string } = $props();

/** The details are saved as the notes of the meal, which hold this many characters. */
const MAX_DETAILS_LENGTH = 500;
let cameraOpen = $state(false);
let confirmOpen = $state(false);
let heading = $state<HTMLElement | null>(null);
let fileInput = $state<HTMLInputElement | null>(null);
let takeButton = $state<HTMLElement | null>(null);
let estimateButton = $state<HTMLElement | null>(null);
let cancelButton = $state<HTMLElement | null>(null);
const estimating = $derived(draft.activity === 'estimating');
const locked = $derived(estimating || draft.readingFiles);

async function chooseFiles(event: Event) {
	const input = event.currentTarget as HTMLInputElement;
	const files = [...(input.files ?? [])];
	input.value = '';
	await draft.addFiles(files);
}

function openGallery() {
	cameraOpen = false;
	fileInput?.click();
}

async function removePhoto(id: string) {
	draft.removePhoto(id);
	await tick();
	takeButton?.focus();
}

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

function restoreFocus(event: Event) {
	event.preventDefault();
	(draft.full ? heading : takeButton)?.focus();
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

<Input
	bind:ref={fileInput}
	type="file"
	accept="image/jpeg,image/png,image/webp"
	multiple
	class="hidden"
	aria-label="Photos from gallery"
	onchange={chooseFiles}
/>

<fieldset class="mt-4 min-w-0 space-y-5" disabled={locked}>
	<div class="space-y-3">
		{#if draft.photos.length}
			<MealPhotos photos={draft.photos} onremove={removePhoto}>
				{#if !draft.full}
					<li>
						<Pressable
							class="aspect-square w-full flex-col items-center justify-center gap-1 rounded-2xl bg-(--text)/5 text-xs"
							onclick={() => (cameraOpen = true)}
						>
							<Plus class="size-5" aria-hidden="true" /> Add photo
						</Pressable>
					</li>
				{/if}
			</MealPhotos>
		{/if}
		<div class="grid grid-cols-1 gap-2 min-[20rem]:grid-cols-2">
			<Button
				bind:ref={takeButton}
				profile={draft.hasSource || draft.meal ? 'plain' : 'highlighted'}
				size="medium"
				class="min-w-0"
				disabled={draft.full}
				onclick={() => (cameraOpen = true)}
			>
				<Camera class="mr-2 size-4" aria-hidden="true" /> Take photo
			</Button>
			<Button
				profile="plain"
				size="medium"
				class="min-w-0"
				disabled={draft.full}
				onclick={() => fileInput?.click()}
			>
				<Images class="mr-2 size-4" aria-hidden="true" /> Gallery
			</Button>
		</div>
		{#if draft.readingFiles}
			<p class="flex items-center gap-2 text-sm">
				<Spinner class="size-4" aria-hidden="true" /> Adding photos…
			</p>
		{:else}
			{#if draft.photoNotice}
				<p class="text-sm wrap-anywhere text-(--status-danger-text)" role="alert">{draft.photoNotice}</p>
			{/if}
			{#if !draft.full}
				<p class="text-sm text-(--text-muted)">
					Tip: a photo of the package label improves the estimate.
				</p>
			{:else if !draft.photoNotice}
				<p class="text-sm text-(--text-muted)">That is the maximum of {MAX_MEAL_PHOTOS} photos.</p>
			{/if}
		{/if}
	</div>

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
		{#if draft.problem?.during === 'estimating'}<MealProblem {...draft.problem} />{/if}
		<Button
			bind:ref={estimateButton}
			profile={draft.hasSource ? 'highlighted' : 'plain'}
			size="large"
			class="w-full"
			disabled={!draft.hasSource || locked}
			onclick={requestEstimate}
		>
			{#if draft.problem && !draft.problem.needsKey}Try again{:else if draft.estimated}Estimate again{:else}Estimate meal{/if}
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

<Dialog bind:open={cameraOpen}>
	<DialogContent
		class="inset-0 top-0 left-0 z-[90] h-dvh max-h-none w-full max-w-none translate-x-0 translate-y-0 gap-0 overflow-hidden rounded-none bg-(--app-overlay-color) p-0 pt-(--app-safe-area-inset-top) pb-(--app-safe-area-inset-bottom) text-(--app-on-color) shadow-none"
		showCloseButton={false}
		onCloseAutoFocus={restoreFocus}
	>
		<DialogTitle class="sr-only">Take photos</DialogTitle>
		{#if cameraOpen}
			<CameraView {draft} ondone={() => (cameraOpen = false)} ongallery={openGallery} />
		{/if}
	</DialogContent>
</Dialog>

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
