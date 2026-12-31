<script lang="ts">
import { navigating } from '$app/state';
import { ChevronRight, Salad } from '@lucide/svelte';
import type { NutritionLogEntry } from '$lib/api-types';
import TrackerSection from '$lib/components/tracker/TrackerSection.svelte';
import { Pressable } from '$lib/components/ui/pressable';
import { Card } from '$lib/components/ui/card';
import { Empty, EmptyTitle } from '$lib/components/ui/empty';
import { Spinner } from '$lib/components/ui/spinner';
import { isReadableImage } from '../../../draft';

let { entries }: { entries: NutritionLogEntry[] } = $props();

function displayTime(value: string) {
	return new Date(value).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}
</script>

<TrackerSection ariaLabel="Food log">
	<Card class={entries.length ? 'gap-0 p-2' : 'gap-0 p-0'}>
	{#if entries.length > 0}
		{#each entries as entry (entry.id)}
			{@const opening = navigating.to?.params?.entryId === entry.id}
			<Pressable
				href="/nutrition/entry/{entry.id}"
				class="min-h-22 w-full items-center gap-3 rounded-2xl p-3 text-left hover:bg-(--text)/4 active:bg-(--text)/8 sm:gap-4"
				aria-busy={opening}
			>
				<span
					class="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-(--text)/5"
				>
					{#if isReadableImage(entry.thumbnail)}
						<img
							src={entry.thumbnail}
							alt=""
							width="64"
							height="64"
							decoding="async"
							class="size-full object-cover"
						/>
					{:else}
						<Salad class="size-6 text-(--text-muted)" aria-hidden="true" />
					{/if}
				</span>
				<span class="min-w-0 flex-1">
					<strong class="line-clamp-2 leading-5 font-medium wrap-anywhere">{entry.name}</strong>
					<span class="mt-1 flex flex-wrap gap-x-3 text-sm text-(--text-muted) tabular-nums">
						<span>{entry.totals.calories} kcal</span>
						<span>{displayTime(entry.createdAt)}</span>
					</span>
				</span>
				<span class="flex size-4 shrink-0 items-center justify-center text-(--text-muted)">
					{#if opening}
						<Spinner class="size-4" aria-hidden="true" />
					{:else}
						<ChevronRight class="size-4" aria-hidden="true" />
					{/if}
				</span>
			</Pressable>
		{/each}
	{:else}
		<Empty class="py-10">
			<EmptyTitle>No meals yet</EmptyTitle>
		</Empty>
	{/if}
	</Card>
</TrackerSection>
