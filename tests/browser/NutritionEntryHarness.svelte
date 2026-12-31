<script lang="ts">
import { provideBottomActionBarState } from '$lib/components/app/action-bar-context.svelte';
import BottomActionBarOutlet from '$lib/components/app/BottomActionBarOutlet.svelte';
import EditMeal from '../../src/routes/nutrition/entry/[entryId]/edit/+page.svelte';
import { Button } from '$lib/components/ui/button';
import type { NutritionEntry as Entry } from '$lib/api-types';
provideBottomActionBarState();

const base = {
	date: '2026-09-05',
	notes: '',
	thumbnail: '',
	totals: { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, count: 0 },
	meals: [
		{
			id: 'meal',
			name: 'Meal',
			photos: [],
			totals: { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, count: 0 },
			ingredients: [
				{
					id: 'rice',
					name: 'Rice',
					quantity: 1,
					unit: 'serving',
					calories: 0,
					proteinG: 0,
					carbsG: 0,
					fatG: 0,
					notes: ''
				}
			]
		}
	]
};
let entry = $state<Entry>({
	...base,
	id: 'first',
	name: 'First meal',
	createdAt: '2026-09-05T12:00:00.000Z'
});
</script>

<Button profile="plain" size="small" onclick={() => (entry = { ...base, id: 'second', name: 'Second meal', createdAt: '2026-09-05T13:00:00.000Z' })}>Open second entry</Button>
<EditMeal data={{ entry }} params={{ entryId: entry.id }} />
<BottomActionBarOutlet />
