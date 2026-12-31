<script lang="ts">
import type { Snippet } from 'svelte';
import { X } from '@lucide/svelte';
import { Pressable } from '$lib/components/ui/pressable';
import { cn } from '$lib/utils';

type Photo = { id: string; imageDataUrl: string; thumbnailDataUrl: string };
type Props = {
	photos: Photo[];
	/** Without this the photos are only shown. */
	onremove?: (id: string) => void;
	/** Extra tiles after the last photo. */
	children?: Snippet;
	class?: string;
};

let { photos, onremove, children, class: className }: Props = $props();
</script>

<ul class={cn('grid grid-cols-3 gap-2 sm:grid-cols-4', className)} aria-label="Photos">
	{#each photos as photo, index (photo.id)}
		<li class="relative aspect-square overflow-hidden rounded-2xl bg-(--text)/5">
			<img
				src={photo.thumbnailDataUrl || photo.imageDataUrl}
				alt={`Meal photo ${index + 1}`}
				class="size-full object-cover"
			/>
			{#if onremove}
				<Pressable
					class="absolute top-0 right-0 size-11 items-center justify-center"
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
