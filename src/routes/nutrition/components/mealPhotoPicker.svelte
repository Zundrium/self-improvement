<script lang="ts">
import { tick } from 'svelte';
import { Camera, Images, Plus } from '@lucide/svelte';
import { Button } from '$lib/components/ui/button';
import { Input } from '$lib/components/ui/input';
import { Pressable } from '$lib/components/ui/pressable';
import { Spinner } from '$lib/components/ui/spinner';
import { MAX_MEAL_PHOTOS } from '$lib/local/nutrition/model';
import type { PhotoDraft } from '../photo-draft.svelte';
import CameraView from './cameraView.svelte';
import FullScreenDialog from './fullScreenDialog.svelte';
import MealPhotos from './mealPhotos.svelte';

type Props = {
	photos: PhotoDraft;
	/** Presents taking a photo as the main action. */
	highlighted?: boolean;
	tip?: string;
};

let { photos, highlighted = false, tip = '' }: Props = $props();
let cameraOpen = $state(false);
let group = $state<HTMLElement | null>(null);
let fileInput = $state<HTMLInputElement | null>(null);
let takeButton = $state<HTMLElement | null>(null);

async function chooseFiles(event: Event) {
	const input = event.currentTarget as HTMLInputElement;
	const files = [...(input.files ?? [])];
	input.value = '';
	await photos.addFiles(files);
}

function openGallery() {
	cameraOpen = false;
	fileInput?.click();
}

async function removePhoto(id: string) {
	photos.remove(id);
	await tick();
	takeButton?.focus();
}

function restoreFocus(event: Event) {
	event.preventDefault();
	(photos.full ? group : takeButton)?.focus();
}
</script>

<div bind:this={group} class="space-y-3 outline-none" role="group" aria-label="Meal photos" tabindex="-1">
	<p class="sr-only" role="status">{photos.announcement}</p>
	<Input
		bind:ref={fileInput}
		type="file"
		accept="image/jpeg,image/png,image/webp"
		multiple
		class="hidden"
		aria-label="Photos from gallery"
		onchange={chooseFiles}
	/>
	{#if photos.items.length}
		<MealPhotos photos={photos.items} onremove={removePhoto}>
			{#if !photos.full}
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
			profile={highlighted ? 'highlighted' : 'plain'}
			size="medium"
			class="min-w-0"
			disabled={photos.full}
			onclick={() => (cameraOpen = true)}
		>
			<Camera class="mr-2 size-4" aria-hidden="true" /> Take photo
		</Button>
		<Button
			profile="plain"
			size="medium"
			class="min-w-0"
			disabled={photos.full}
			onclick={() => fileInput?.click()}
		>
			<Images class="mr-2 size-4" aria-hidden="true" /> Gallery
		</Button>
	</div>
	{#if photos.readingFiles}
		<p class="flex items-center gap-2 text-sm">
			<Spinner class="size-4" aria-hidden="true" /> Adding photos…
		</p>
	{:else}
		{#if photos.notice}
			<p class="text-sm wrap-anywhere text-(--status-danger-text)" role="alert">{photos.notice}</p>
		{/if}
		{#if photos.full && !photos.notice}
			<p class="text-sm text-(--text-muted)">That is the maximum of {MAX_MEAL_PHOTOS} photos.</p>
		{:else if tip && !photos.full}
			<p class="text-sm text-(--text-muted)">{tip}</p>
		{/if}
	{/if}
</div>

<FullScreenDialog bind:open={cameraOpen} title="Take photos" onCloseAutoFocus={restoreFocus}>
	{#if cameraOpen}
		<CameraView {photos} ondone={() => (cameraOpen = false)} ongallery={openGallery} />
	{/if}
</FullScreenDialog>
