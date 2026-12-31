<script lang="ts">
import type { NutritionEntry } from '$lib/api-types';
import { provideBottomActionBarState } from '$lib/components/app/action-bar-context.svelte';
import BottomActionBarOutlet from '$lib/components/app/BottomActionBarOutlet.svelte';
import EditMeal from '../../src/routes/nutrition/entry/[entryId]/edit/+page.svelte';
import MealView from '../../src/routes/nutrition/entry/[entryId]/+page.svelte';
import FoodLogSection from '../../src/routes/nutrition/log/[date]/components/foodLogSection.svelte';

type Props = { screen: 'log' | 'view' | 'edit'; entry: NutritionEntry };
let { screen, entry }: Props = $props();
provideBottomActionBarState();
</script>

{#if screen === 'log'}
	<FoodLogSection entries={[entry]} />
{:else if screen === 'view'}
	<MealView data={{ entry }} params={{ entryId: entry.id }} />
{:else}
	<EditMeal data={{ entry }} params={{ entryId: entry.id }} />
{/if}
<BottomActionBarOutlet />
