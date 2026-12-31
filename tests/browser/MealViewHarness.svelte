<script lang="ts">
import type { NutritionEntry } from '$lib/api-types';
import { provideBottomActionBarState } from '$lib/components/app/action-bar-context.svelte';
import { providePageTitleState } from '$lib/components/app/page-title-context.svelte';
import BottomActionBarOutlet from '$lib/components/app/BottomActionBarOutlet.svelte';
import TrackerTitle from '$lib/components/tracker/TrackerTitle.svelte';
import { getTrackerForPathname } from '$lib/trackers/registry';
import EditMeal from '../../src/routes/nutrition/entry/[entryId]/edit/+page.svelte';
import MealView from '../../src/routes/nutrition/entry/[entryId]/+page.svelte';
import FoodLogSection from '../../src/routes/nutrition/log/[date]/components/foodLogSection.svelte';

type Props = { screen: 'log' | 'view' | 'edit'; entry: NutritionEntry };
let { screen, entry }: Props = $props();
provideBottomActionBarState();
const pageTitle = providePageTitleState();
const tracker = getTrackerForPathname('/nutrition');
</script>

{#if tracker && pageTitle.current}<TrackerTitle {tracker} pageTitle={pageTitle.current} />{/if}
{#if screen === 'log'}
	<FoodLogSection entries={[entry]} />
{:else if screen === 'view'}
	<MealView data={{ entry }} params={{ entryId: entry.id }} />
{:else}
	<EditMeal data={{ entry }} params={{ entryId: entry.id }} />
{/if}
<BottomActionBarOutlet />
