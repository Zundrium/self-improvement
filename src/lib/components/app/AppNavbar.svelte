<script lang="ts">
import { navigating, page } from '$app/state';
import { ChevronDown, Grip, House, LoaderCircle, UserRound } from '@lucide/svelte';
import { apiRequest } from '$lib/api';
import type { DaySummaryData, GamificationData, LocalProfile } from '$lib/api-types';
import { Pressable } from '$lib/components/ui/pressable/index';
import { closeDrawer as animateDrawerClose, drawerEnter, spin } from '$lib/motion/gsap';
import type { AppTracker } from '$lib/trackers/registry';
import AppDrawer from '$lib/components/app/AppDrawer.svelte';
import UserCard from '$lib/components/app/UserCard.svelte';

type Drawer = 'apps' | 'user';
type Props = {
	profile: LocalProfile;
	trackers: AppTracker[];
	gamification: GamificationData;
	daySummary?: DaySummaryData;
};

let { profile, trackers, gamification, daySummary }: Props = $props();
let activeDrawer = $state<Drawer>();
let daySummaryLoading = $state(false);
let daySummaryFailed = $state(false);
let drawerDaySummary = $state<DaySummaryData>();
let navigationElement: HTMLElement | undefined;
let drawerElement = $state<HTMLElement>();
let drawerClosing = false;

$effect(() => {
	if (daySummary) drawerDaySummary = daySummary;
});

function matchesPath(pathname: string, activePrefix: string) {
	return activePrefix === '/' ? pathname === '/' : pathname.startsWith(activePrefix);
}

function isActive(activePrefix: string) {
	return matchesPath(page.url.pathname, activePrefix);
}

function isPending(activePrefix: string) {
	return Boolean(navigating.to && matchesPath(navigating.to.url.pathname, activePrefix));
}

async function toggleDrawer(drawer: Drawer) {
	if (activeDrawer === drawer) return void closeDrawer();
	if (activeDrawer) await closeDrawer();
	activeDrawer = drawer;
	if (drawer === 'apps') void loadDaySummary();
}

async function closeDrawer() {
	if (!activeDrawer || drawerClosing) return;
	drawerClosing = true;
	await animateDrawerClose(drawerElement);
	dismissDrawer();
}

function dismissDrawer() {
	activeDrawer = undefined;
	drawerClosing = false;
}

function closeDrawerOutside(event: PointerEvent) {
	const target = event.target;
	if (target instanceof Node && !navigationElement?.contains(target)) void closeDrawer();
}

function closeDrawerOnEscape(event: KeyboardEvent) {
	if (event.key === 'Escape') void closeDrawer();
}

async function loadDaySummary() {
	const date = page.url.searchParams.get('date');
	// A summary of the same day stays visible while its newer values load.
	if (!hasDaySummaryFor(date)) {
		drawerDaySummary = undefined;
		daySummaryLoading = true;
	}
	daySummaryFailed = false;
	try {
		drawerDaySummary = await apiRequest<DaySummaryData>(daySummaryPath(date));
	} catch {
		daySummaryFailed = true;
	} finally {
		daySummaryLoading = false;
	}
}

function hasDaySummaryFor(date: string | null) {
	if (!drawerDaySummary) return false;
	return date ? drawerDaySummary.date === date : drawerDaySummary.date === drawerDaySummary.today;
}

function daySummaryPath(date: string | null) {
	return date ? `/api/app/day-summary?date=${encodeURIComponent(date)}` : '/api/app/day-summary';
}
</script>

<svelte:window onpointerdown={closeDrawerOutside} onkeydown={closeDrawerOnEscape} />

<nav bind:this={navigationElement} class="relative z-[80] shrink-0" aria-label="Main navigation">
	{#if activeDrawer}
		<div
			bind:this={drawerElement}
			id="navigation-drawer"
			class="no-scrollbar absolute inset-x-0 bottom-full z-40 max-h-[calc(100svh-4rem-var(--app-safe-area-inset-top)-var(--app-safe-area-inset-bottom))] overflow-y-auto bg-(--bg-elevated)"
			use:drawerEnter={dismissDrawer}
		>
			<div
				class="flex h-5 touch-none items-center justify-center"
				data-drawer-handle
				aria-hidden="true"
			>
				<span class="h-1 w-10 rounded-full bg-(--text)/16"></span>
			</div>
			{#if activeDrawer === 'user'}
				<UserCard {profile} {gamification} onSelect={closeDrawer} />
			{:else if drawerDaySummary && !daySummaryLoading}
				<AppDrawer {trackers} daySummary={drawerDaySummary} onSelect={closeDrawer} />
			{:else if daySummaryFailed}
				<Pressable
					type="button"
					class="app-gutter flex min-h-48 w-full items-center justify-center text-sm text-(--text-muted)"
					onclick={() => void loadDaySummary()}
				>
					Tracker summary unavailable. Tap to retry.
				</Pressable>
			{:else}
				<div class="flex min-h-48 items-center justify-center" aria-label="Loading tracker apps">
					<span class="inline-flex" use:spin><LoaderCircle class="size-6 text-(--text-muted)" /></span>
				</div>
			{/if}
		</div>
	{/if}
	<div
		class="app-gutter relative z-50 bg-(--navbar-background) pb-[var(--app-safe-area-inset-bottom)]"
	>
		<div class="mx-auto grid h-16 w-full max-w-(--app-compact-max-width) grid-cols-3 items-stretch">
			<Pressable
				href="/"
				class="flex touch-manipulation items-center justify-center rounded-2xl text-(--text-muted) hover:text-(--text)"
				aria-label="Home"
				aria-current={isActive('/') ? 'page' : undefined}
				aria-busy={isPending('/')}
				data-motion-press
				onclick={closeDrawer}
			>
				<span
					class="flex size-11 items-center justify-center rounded-2xl bg-(--navbar-item-background) text-(--text)"
				>
					{#if isPending('/')}
						<span class="inline-flex" use:spin><LoaderCircle class="size-6" /></span>
					{:else}
						<House class="size-6" />
					{/if}
				</span>
			</Pressable>

			<Pressable
				type="button"
				class="flex items-center justify-center rounded-2xl text-(--text-muted) hover:text-(--text)"
				aria-label={activeDrawer === 'apps' ? 'Close app drawer' : 'Open app drawer'}
				aria-controls="navigation-drawer"
				aria-expanded={activeDrawer === 'apps'}
				onclick={() => void toggleDrawer('apps')}
			>
				<span
					class="flex size-11 items-center justify-center rounded-2xl bg-(--navbar-item-background) text-(--text)"
				>
					{#if activeDrawer === 'apps'}
						<ChevronDown class="size-6" />
					{:else}
						<Grip class="size-6" aria-hidden="true" />
					{/if}
				</span>
			</Pressable>

			<Pressable
				type="button"
				class="flex items-center justify-center rounded-2xl text-(--text-muted) hover:text-(--text)"
				aria-label={activeDrawer === 'user' ? 'Close user card' : 'Open user card'}
				aria-controls="navigation-drawer"
				aria-expanded={activeDrawer === 'user'}
				onclick={() => void toggleDrawer('user')}
			>
				<span
					data-glimmer-target
					class="flex size-11 items-center justify-center rounded-2xl bg-(--navbar-item-background) text-(--text)"
				>
					{#if activeDrawer === 'user'}
						<ChevronDown class="size-6" />
					{:else}
						<UserRound class="size-6" />
					{/if}
				</span>
			</Pressable>
		</div>
	</div>
</nav>
