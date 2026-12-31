<script lang="ts">
import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { Info, Settings, X } from '@lucide/svelte';
import type { PageTitleContent } from '$lib/components/app/page-title-context.svelte';
import { Button } from '$lib/components/ui/button/index';
import { cn } from '$lib/utils';
import type { TrackerColors } from '$lib/trackers/registry';

type TitledFeature = {
	label: string;
	href: string;
	colors: TrackerColors;
	settingsHref: string | null;
	infoHref?: string;
};
type Props = {
	tracker: TitledFeature;
	settingsActive?: boolean;
	/** Replaces the tracker name and its buttons. */
	pageTitle?: PageTitleContent;
	class?: string;
};

let { tracker, settingsActive = false, pageTitle, class: className }: Props = $props();
</script>

<div
	class={cn(
		'mx-auto grid w-full max-w-(--app-compact-max-width) items-center',
		'grid-cols-[3rem_minmax(0,1fr)_3rem]',
		className
	)}
>
	{#if !pageTitle && !settingsActive && tracker.infoHref}
		<Button
			href={tracker.infoHref}
			target="_blank"
			rel="noreferrer"
			profile="text"
			size="medium" format="icon"
			class="tracker-title-color"
			aria-label={`About ${tracker.label}`}
			title={`Watch the ${tracker.label.toLowerCase()} source video on YouTube`}
		>
			<Info class="size-4" />
		</Button>
	{:else}
		<span aria-hidden="true"></span>
	{/if}
	<h1 class="tracker-title-color text-center text-sm font-medium">
		{#if pageTitle}{pageTitle.title}{:else}{tracker.label}{settingsActive ? ' settings' : ''}{/if}
	</h1>
	{#if pageTitle}
		<Button
			href={pageTitle.closeHref}
			profile="text"
			size="medium" format="icon"
			class="tracker-title-color"
			aria-label={pageTitle.closeLabel}
			onclick={pageTitle.onclose}
		>
			<X class="size-5" aria-hidden="true" />
		</Button>
	{:else if tracker.settingsHref && !settingsActive}
		<Button
			type="button"
			profile="text"
			size="medium" format="icon"
			class="tracker-title-color"
			aria-label={`${tracker.label} settings`}
			onclick={() => void goto(resolve(tracker.settingsHref as '/'))}
		>
			<Settings class="size-4" />
		</Button>
	{:else}
		<span aria-hidden="true"></span>
	{/if}
</div>
