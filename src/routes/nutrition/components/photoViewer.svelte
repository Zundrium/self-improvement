<script lang="ts">
import { ChevronLeft, ChevronRight, X } from '@lucide/svelte';
import type { NutritionPhoto } from '$lib/api-types';
import { Pressable } from '$lib/components/ui/pressable';
import { visibleImage } from '../draft';
import FullScreenDialog from './fullScreenDialog.svelte';
import { PhotoGestures } from './photo-gestures.svelte';
import UnreadablePhoto from './unreadablePhoto.svelte';

let { photos }: { photos: NutritionPhoto[] } = $props();

let shown = $state(false);
/** The photos stay in place while the closed viewer fades out. */
let used = $state(false);
let index = $state(0);
let frame = $state<HTMLElement | null>(null);
let opener: HTMLElement | null = null;
const images = $state<Array<HTMLImageElement | null>>([]);
const gestures = new PhotoGestures({
	frame: () => frame?.getBoundingClientRect(),
	photo: () => {
		const image = images[index];
		return image?.naturalWidth
			? { width: image.naturalWidth, height: image.naturalHeight }
			: undefined;
	},
	onturn: turn
});
const last = $derived(photos.length - 1);
/** Pulling past the first or the last photo gives resistance. */
const swipe = $derived(
	photos[index + (gestures.swipe < 0 ? 1 : -1)] ? gestures.swipe : gestures.swipe / 4
);
const motion = $derived(gestures.touching ? '' : 'transition-transform duration-300 ease-out');
const roundButton =
	'size-12 items-center justify-center rounded-full bg-(--app-overlay-color)/60 text-(--app-on-color) focus-visible:ring-(--app-on-color) focus-visible:ring-offset-0';

/** Focus goes back to `from` when the viewer closes. */
export function open(photo: number, from: HTMLElement) {
	gestures.reset();
	index = photo;
	opener = from;
	used = true;
	shown = true;
}

function turn(step: 1 | -1) {
	if (!photos[index + step]) return;
	gestures.reset();
	index += step;
}

function keydown(event: KeyboardEvent) {
	if (!shown) return;
	if (event.key === 'ArrowRight') turn(1);
	if (event.key === 'ArrowLeft') turn(-1);
}

function restoreFocus(event: Event) {
	event.preventDefault();
	opener?.focus();
}
</script>

<svelte:window onkeydown={keydown} onresize={() => gestures.reset()} />

<FullScreenDialog bind:open={shown} title="Meal photos" onCloseAutoFocus={restoreFocus}>
	{#if used}
		<div
			class="absolute inset-0 touch-none select-none"
			role="presentation"
			onpointerdown={(event) => gestures.down(event)}
			onpointermove={(event) => gestures.move(event)}
			onpointerup={(event) => gestures.up(event)}
			onpointercancel={(event) => gestures.cancel(event)}
		>
			<div
				bind:this={frame}
				class="absolute inset-x-0 top-[calc(var(--app-safe-area-inset-top)+4rem)] {last > 0
					? 'bottom-[calc(var(--app-safe-area-inset-bottom)+4.5rem)]'
					: 'bottom-[calc(var(--app-safe-area-inset-bottom)+1rem)]'}"
			>
				<ul
					class="flex h-full {motion}"
					style:transform="translate3d(calc({-100 * index}% + {swipe}px), 0, 0)"
				>
					{#each photos as photo, position (photo.id)}
						{@const image = visibleImage(photo)}
						{@const current = position === index}
						<li class="size-full shrink-0" aria-hidden={!current}>
							{#if image}
								<img
									bind:this={images[position]}
									src={image}
									alt={`Meal photo ${position + 1}`}
									draggable="false"
									class="size-full object-contain {motion}"
									style:transform={current
										? `translate3d(${gestures.x}px, ${gestures.y}px, 0) scale(${gestures.scale})`
										: undefined}
								/>
							{:else}
								<UnreadablePhoto class="text-sm" />
							{/if}
						</li>
					{/each}
				</ul>
			</div>
		</div>
		<Pressable
			class="{roundButton} absolute top-[calc(var(--app-safe-area-inset-top)+0.5rem)] right-3"
			aria-label="Close photo"
			onclick={() => (shown = false)}
		>
			<X class="size-6" aria-hidden="true" />
		</Pressable>
		{#if last > 0}
			<div
				class="absolute bottom-[calc(var(--app-safe-area-inset-bottom)+0.75rem)] left-1/2 flex -translate-x-1/2 items-center gap-4"
			>
				<Pressable
					class={roundButton}
					aria-label="Previous photo"
					aria-disabled={index === 0}
					onclick={() => turn(-1)}
				>
					<ChevronLeft class="size-6" aria-hidden="true" />
				</Pressable>
				<p
					class="rounded-full bg-(--app-overlay-color)/60 px-3 py-1 text-sm whitespace-nowrap tabular-nums"
					role="status"
				>
					{index + 1} of {photos.length}
				</p>
				<Pressable
					class={roundButton}
					aria-label="Next photo"
					aria-disabled={index === last}
					onclick={() => turn(1)}
				>
					<ChevronRight class="size-6" aria-hidden="true" />
				</Pressable>
			</div>
		{/if}
	{/if}
</FullScreenDialog>
