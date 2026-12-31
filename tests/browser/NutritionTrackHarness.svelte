<script lang="ts">
import { provideBottomActionBarState } from '$lib/components/app/action-bar-context.svelte';
import { providePageTitleState } from '$lib/components/app/page-title-context.svelte';
import BottomActionBarOutlet from '$lib/components/app/BottomActionBarOutlet.svelte';
import TrackerTitle from '$lib/components/tracker/TrackerTitle.svelte';
import { getTrackerForPathname } from '$lib/trackers/registry';
import NutritionTrack from '../../src/routes/nutrition/track/+page.svelte';
provideBottomActionBarState();
const pageTitle = providePageTitleState();
const tracker = getTrackerForPathname('/nutrition');
</script>

{#if tracker && pageTitle.current}<TrackerTitle {tracker} pageTitle={pageTitle.current} />{/if}
<NutritionTrack data={{ date: '2026-09-05' }} params={{}} />
<BottomActionBarOutlet />
