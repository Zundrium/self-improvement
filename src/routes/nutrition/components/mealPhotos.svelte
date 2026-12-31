<script lang="ts">
import type { Snippet } from 'svelte';
import { X } from '@lucide/svelte';
import type { NutritionPhoto } from '$lib/api-types';
import { Pressable } from '$lib/components/ui/pressable';
import { cn } from '$lib/utils';
import { isReadableImage, visibleImage } from '../draft';
import PhotoViewer from './photoViewer.svelte';
import UnreadablePhoto from './unreadablePhoto.svelte';

type Props = {
	photos: NutritionPhoto[];
	/** Without this the photos are only shown. */
	onremove?: (id: string) => void;
	/** Extra tiles after the last photo. */
	children?: Snippet;
	class?: string;
};

let { photos, onremove, children, class: className }: Props = $props();
let viewer = $state<PhotoViewer>();
</script>

<ul class={cn('grid grid-cols-3 gap-2 sm:grid-cols-4', className)} aria-label="Photos">
	{#each photos as photo, index (photo.id)}
		{@const image = isReadableImage(photo.thumbnailDataUrl) ? photo.thumbnailDataUrl : visibleImage(photo)}
		<li class="relative aspect-square overflow-hidden rounded-2xl bg-(--text)/5">
			{#if image}
				<Pressable
					class="size-full rounded-2xl focus-visible:ring-inset disabled:opacity-100"
					aria-label={`View photo ${index + 1}`}
					onclick={(event) => viewer?.open(index, event.currentTarget as HTMLElement)}
				>
					<img src={image} alt={`Meal photo ${index + 1}`} class="size-full object-cover" />
				</Pressable>
			{:else}
				<UnreadablePhoto class="items-start justify-end gap-1 text-left text-xs text-(--text-muted)" />
			{/if}
			{#if onremove}
				<Pressable
					class="absolute top-0 right-0 h-11 w-11 max-w-[45%] items-center justify-center"
					aria-label={`Remove photo ${index + 1}`}
					onclick={() => onremove(photo.id)}
				>
					<span
						class="flex size-7 items-center justify-center rounded-full bg-(--app-overlay-color)/70 text-(--app-on-color)"
					>
						<X class="size-4" aria-hidden="true" />
					</span>
				</Pressable>
			{/if}
		</li>
	{/each}
	{@render children?.()}
</ul>

<PhotoViewer bind:this={viewer} {photos} />
