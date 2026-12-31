<script lang="ts">
import { onMount } from 'svelte';
import { X } from '@lucide/svelte';
import PageActionBar from '$lib/components/app/PageActionBar.svelte';
import { BottomActionButton, BottomActionGroup } from '$lib/components/ui/bottom-action-bar';
import { Button } from '$lib/components/ui/button';
import { Spinner } from '$lib/components/ui/spinner';
import MealCorrection from '../../components/mealCorrection.svelte';
import MealDateTime from '../../components/mealDateTime.svelte';
import MealEditor from '../../components/mealEditor.svelte';
import MealPhotos from '../../components/mealPhotos.svelte';
import MealProblem from '../../components/mealProblem.svelte';
import type { MealDraft } from '../meal-draft.svelte';

type Props = {
	draft: MealDraft;
	closeHref: string;
	/** Set when the meal was saved but the food log did not open. */
	openLogError: string;
	onsave: () => void;
	onopenlog: () => void;
};
let { draft = $bindable(), closeHref, openLogError, onsave, onopenlog }: Props = $props();
let heading = $state<HTMLElement | null>(null);
const hasSource = $derived(draft.photos.length > 0 || draft.details.trim() !== '');

onMount(() => {
	heading?.parentElement?.scrollIntoView();
	heading?.focus({ preventScroll: true });
});
</script>

<header class="flex items-center justify-between gap-3">
	<h2 bind:this={heading} tabindex="-1" class="text-2xl font-medium tracking-[-0.04em] outline-none">
		{draft.estimated ? 'Check your meal' : 'Enter your meal'}
	</h2>
	<Button href={closeHref} profile="plain" size="small" format="icon" aria-label="Close">
		<X class="size-5" aria-hidden="true" />
	</Button>
</header>

<fieldset class="mt-4 min-w-0 space-y-5" disabled={draft.activity !== 'idle'}>
	<div class="space-y-2">
		{#if draft.photos.length}<MealPhotos photos={draft.photos} class="grid-cols-4" />{/if}
		{#if draft.details.trim()}
			<p class="line-clamp-2 text-sm wrap-anywhere text-(--text-muted)">{draft.details}</p>
		{/if}
		<Button profile="plain" size="small" onclick={() => draft.show('compose')}>
			{hasSource ? 'Edit photos or details' : 'Add photos or details'}
		</Button>
	</div>
	{#if draft.meal}<MealEditor bind:meal={draft.meal} />{/if}
</fieldset>

{#if draft.estimated}
	<div class="mt-8">
		<MealCorrection
			bind:value={draft.correction}
			busy={draft.activity === 'refining'}
			reply={draft.reply}
			problem={draft.problem?.during === 'refining' ? draft.problem : null}
			onsubmit={() => draft.refine()}
			oncancel={() => draft.cancelRequest()}
		/>
	</div>
{/if}

<fieldset class="mt-5 min-w-0" disabled={draft.activity !== 'idle'}>
	<MealDateTime bind:date={draft.date} bind:time={draft.time} />
</fieldset>

<PageActionBar contentClass="max-w-xl" mobileOnly={false}>
	<div class="space-y-3">
		{#if draft.problem?.during === 'saving'}<MealProblem {...draft.problem} />{/if}
		{#if openLogError}<MealProblem message={openLogError} />{/if}
		<BottomActionGroup>
			{#if draft.activity === 'saved'}
				<BottomActionButton tone="primary" onclick={onopenlog}>Open food log</BottomActionButton>
			{:else}
				<BottomActionButton tone="primary" disabled={draft.activity !== 'idle'} onclick={onsave}>
					{#if draft.activity === 'saving'}
						<Spinner class="mr-2 size-4" aria-hidden="true" /> Saving…
					{:else}
						Save meal
					{/if}
				</BottomActionButton>
			{/if}
		</BottomActionGroup>
	</div>
</PageActionBar>
