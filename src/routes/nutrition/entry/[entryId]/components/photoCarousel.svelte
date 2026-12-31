<script lang="ts">
import type { NutritionPhoto } from '$lib/api-types';
import { Pressable } from '$lib/components/ui/pressable';
import { prefersReducedMotion } from '$lib/motion/preference';
import PhotoViewer from '../../../components/photoViewer.svelte';
import UnreadablePhoto from '../../../components/unreadablePhoto.svelte';
import { isReadableImage, visibleImage } from '../../../draft';

let { photos }: { photos: NutritionPhoto[] } = $props();
let viewer = $state<PhotoViewer>();
let row = $state<HTMLElement | null>(null);
let current = $state(0);
const several = $derived(photos.length > 1);
/** Leaves room for the choices below several photos, also on a small phone. */
const HEIGHT = 'min(50svh, 28rem, 100svh - 20.5rem)';

function followScroll() {
	if (row) current = Math.round(row.scrollLeft / row.clientWidth);
}

function show(index: number) {
	row?.scrollTo({
		left: index * row.clientWidth,
		behavior: prefersReducedMotion() ? 'instant' : 'smooth'
	});
}
</script>

<div class="space-y-3">
	<ul
		bind:this={row}
		style:height={several ? HEIGHT : undefined}
		class="no-scrollbar relative flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-3xl bg-(--text)/5"
		aria-label="Photos"
		onscroll={followScroll}
	>
		{#each photos as photo, index (photo.id)}
			{@const image = visibleImage(photo)}
			<li class="size-full shrink-0 snap-center snap-always">
				{#if image}
					<Pressable
						class="flex size-full rounded-3xl focus-visible:ring-inset"
						aria-label={`Open photo ${index + 1} of ${photos.length}`}
						onclick={(event) => viewer?.open(index, event.currentTarget as HTMLElement)}
					>
						<img src={image} alt={`Meal photo ${index + 1}`} class="w-full object-contain" style:height={several ? '100%' : undefined} style:max-height={HEIGHT} />
					</Pressable>
				{:else}
					<UnreadablePhoto class="py-16 text-sm text-(--text-muted)" />
				{/if}
			</li>
		{/each}
	</ul>
	{#if several}
		<ul class="flex justify-center gap-2" aria-label="Choose a photo">
			{#each photos as photo, index (photo.id)}
				{@const image = isReadableImage(photo.thumbnailDataUrl) ? photo.thumbnailDataUrl : visibleImage(photo)}
				<li>
					<Pressable
						class="size-12 items-center justify-center overflow-hidden rounded-xl bg-(--text)/5 text-sm {index === current
							? 'ring-2 ring-(--text) ring-offset-2 ring-offset-(--bg)'
							: 'opacity-60'}"
						aria-label={`Show photo ${index + 1}`}
						aria-current={index === current}
						onclick={() => show(index)}
					>
						{#if image}
							<img src={image} alt="" class="size-full object-cover" />
						{:else}
							{index + 1}
						{/if}
					</Pressable>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<PhotoViewer bind:this={viewer} {photos} />
