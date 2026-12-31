<script lang="ts">
import type { NutritionIngredient } from '$lib/api-types';

let { ingredients }: { ingredients: NutritionIngredient[] } = $props();
</script>

{#if ingredients.length}
	<div>
		<h3 class="text-sm font-medium">Ingredients</h3>
		<ul class="mt-1">
			{#each ingredients as { id, name, quantity, unit, calories } (id)}
				<li class="flex min-h-14 items-center gap-4 py-2">
					<div class="min-w-0 flex-1">
						<p class="text-sm font-medium wrap-anywhere">{name}</p>
						<p class="text-xs wrap-anywhere text-(--text-muted)">{quantity} {unit}</p>
					</div>
					<p class="shrink-0 text-sm tabular-nums">{Math.round(calories)} kcal</p>
				</li>
			{/each}
		</ul>
	</div>
{/if}
