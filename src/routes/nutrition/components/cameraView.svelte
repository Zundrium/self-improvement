<script lang="ts">
import { onDestroy, onMount, tick } from 'svelte';
import { SwitchCamera } from '@lucide/svelte';
import { Button } from '$lib/components/ui/button';
import { Pressable } from '$lib/components/ui/pressable';
import { Spinner } from '$lib/components/ui/spinner';
import { MAX_MEAL_PHOTOS } from '$lib/local/nutrition/model';
import { prefersReducedMotion } from '$lib/motion/preference';
import { CameraSession } from '../camera-session.svelte';
import type { PhotoDraft } from '../photo-draft.svelte';
import MealPhotos from './mealPhotos.svelte';

type Props = { photos: PhotoDraft; ondone: () => void; ongallery: () => void };
let { photos, ondone, ongallery }: Props = $props();

let video = $state<HTMLVideoElement | null>(null);
let flash = $state<HTMLElement | null>(null);
let shutter = $state<HTMLElement | null>(null);
let captureError = $state('');
const camera = new CameraSession(() => video);

function takePhoto() {
	if (camera.status !== 'ready' || photos.full) return;
	captureError = '';
	try {
		photos.add(camera.capture());
		showFlash();
	} catch (cause) {
		captureError = cause instanceof Error ? cause.message : 'That did not work. Try again.';
	}
}

function showFlash() {
	const opacity = prefersReducedMotion() ? 0.4 : 1;
	flash?.animate([{ opacity }, { opacity: 0 }], { duration: 300, easing: 'ease-out' });
}

async function removePhoto(id: string) {
	photos.remove(id);
	await tick();
	shutter?.focus();
}

onMount(() => void camera.start());
onDestroy(() => camera.stop());
</script>

<svelte:document
	onvisibilitychange={() => (document.hidden ? camera.suspend() : camera.resume())}
/>

<div class="app-gutter mx-auto w-full max-w-md shrink-0 space-y-2 py-3">
	<MealPhotos photos={photos.items} onremove={removePhoto} class="grid-cols-4">
		{#each { length: MAX_MEAL_PHOTOS - photos.items.length }}
			<li
				class="aspect-square rounded-2xl border border-dashed border-(--app-on-color)/40"
				aria-hidden="true"
			></li>
		{/each}
	</MealPhotos>
	<p class="text-center text-sm font-medium" role="status">
		{photos.items.length} of {MAX_MEAL_PHOTOS} photos{photos.full ? '. Tap Done to continue.' : ''}
	</p>
</div>

<div class="relative min-h-0 flex-1">
	<!-- The preview shows the whole frame, so what is visible is what is captured. -->
	<video
		bind:this={video}
		autoplay
		playsinline
		muted
		class="absolute inset-0 size-full object-contain {camera.facingMode === 'user' ? '-scale-x-100' : ''}"
	></video>
	<div
		bind:this={flash}
		class="pointer-events-none absolute inset-0 bg-(--app-on-color) opacity-0"
		data-camera-flash
		aria-hidden="true"
	></div>
	{#if camera.status === 'opening'}
		<div class="absolute inset-0 flex flex-col items-center justify-center gap-3">
			<Spinner class="size-8 border-(--app-on-color)/20 border-t-(--app-on-color)" />
			<p class="text-sm">Opening camera…</p>
		</div>
	{:else if camera.status === 'error'}
		<div class="app-gutter absolute inset-0 flex flex-col items-center justify-center overflow-y-auto text-center">
			<div class="max-w-xs space-y-4" role="alert">
				<p class="text-lg font-medium">Camera unavailable</p>
				<p class="text-sm leading-6">{camera.error}</p>
			</div>
			<div class="mt-6 flex w-full max-w-xs flex-col gap-2">
				<Button profile="highlighted" size="medium" onclick={ongallery}>Open gallery</Button>
				<Button profile="text" size="medium" onclick={() => camera.start()}>Try again</Button>
			</div>
		</div>
	{/if}
	{#if captureError}
		<p
			class="absolute inset-x-4 bottom-4 rounded-2xl bg-(--app-overlay-color)/80 p-3 text-center text-sm"
			role="alert"
		>
			{captureError}
		</p>
	{/if}
</div>

<div class="mx-auto grid w-full max-w-md shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 py-4">
	<div class="flex justify-start">
		{#if camera.status !== 'error'}
			<Button
				profile="text"
				size="medium"
				disabled={camera.status !== 'ready'}
				onclick={() => camera.switchCamera()}
			>
				<SwitchCamera class="mr-2 size-5" aria-hidden="true" /> Flip
			</Button>
		{/if}
	</div>
	{#if camera.status !== 'error'}
		<Pressable
			bind:ref={shutter}
			class="size-18 items-center justify-center rounded-full border-4 border-(--app-on-color) p-1"
			aria-label="Take photo"
			disabled={camera.status !== 'ready' || photos.full}
			onclick={takePhoto}
		>
			<span class="size-full rounded-full bg-(--app-on-color)"></span>
		</Pressable>
	{:else}
		<span></span>
	{/if}
	<div class="flex justify-end">
		<Button profile="active" size="medium" onclick={ondone}>
			{camera.status === 'error' ? 'Close' : 'Done'}
		</Button>
	</div>
</div>
