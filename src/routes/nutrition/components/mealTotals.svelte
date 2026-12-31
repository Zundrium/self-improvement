<script lang="ts">
import { type EditableIngredient, totalIngredients } from '../draft';

let { ingredients }: { ingredients: EditableIngredient[] } = $props();
const totals = $derived(totalIngredients(ingredients));
const values = $derived([
	{ label: 'Calories', value: `${Math.round(totals.calories)}`, unit: 'kcal' },
	{ label: 'Protein', value: totals.proteinG.toFixed(1), unit: 'g' },
	{ label: 'Carbs', value: totals.carbsG.toFixed(1), unit: 'g' },
	{ label: 'Fat', value: totals.fatG.toFixed(1), unit: 'g' }
]);
</script>

<dl class="grid grid-cols-[1.5fr_1fr_1fr_1fr] gap-1 rounded-3xl bg-(--text)/5 px-2 py-4 min-[22rem]:grid-cols-4 min-[22rem]:gap-2 min-[22rem]:px-3 text-center" aria-label="Meal totals">
	{#each values as { label, value, unit } (label)}
		<div class="flex min-w-0 flex-col-reverse gap-0.5">
			<dt class="text-xs text-(--text-muted)">{label}</dt>
			<dd class="flex flex-wrap items-baseline justify-center gap-x-0.5 font-medium tabular-nums">
				{value}{' '}<span class="text-xs font-normal text-(--text-muted)">{unit}</span>
			</dd>
		</div>
	{/each}
</dl>
