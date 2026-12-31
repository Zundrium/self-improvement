<script lang="ts">
import { Field, FieldLabel } from '$lib/components/ui/field';
import { Textarea } from '$lib/components/ui/textarea';
import type { EditableMeal } from '../draft';
import MealIngredients from './mealIngredients.svelte';
import MealTotals from './mealTotals.svelte';

let { meal = $bindable() }: { meal: EditableMeal } = $props();
</script>

<div class="space-y-5">
	<Field>
		<FieldLabel for="meal-name-{meal.id}">Meal name</FieldLabel>
		<!-- A long name wraps, but stays one line of text. -->
		<Textarea
			id="meal-name-{meal.id}"
			class="min-h-12 text-base font-medium"
			rows={1}
			onkeydown={(event) => event.key === 'Enter' && event.preventDefault()}
			bind:value={meal.name}
			maxlength={120}
			placeholder="e.g. Lunch"
		/>
	</Field>
	<MealTotals ingredients={meal.ingredients} />
	<MealIngredients bind:ingredients={meal.ingredients} />
</div>
