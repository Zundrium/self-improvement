<script lang="ts">
import { Field, FieldLabel } from '$lib/components/ui/field';
import { Input } from '$lib/components/ui/input';
import type { EditableIngredient } from '../draft';

type Props = { item: EditableIngredient; nameInput?: HTMLInputElement | null };
let { item = $bindable(), nameInput = $bindable(null) }: Props = $props();

const nutrition = [
	{ key: 'calories', label: 'Calories (kcal)' },
	{ key: 'proteinG', label: 'Protein (g)' },
	{ key: 'carbsG', label: 'Carbs (g)' },
	{ key: 'fatG', label: 'Fat (g)' }
] as const;

/** Lets a new number replace the old one instead of being typed next to it. */
function selectValue(event: FocusEvent) {
	(event.currentTarget as HTMLInputElement).select();
}
</script>

<div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
	<Field class="col-span-2 sm:col-span-4">
		<FieldLabel for="ingredient-name-{item.id}">Name</FieldLabel>
		<Input
			bind:ref={nameInput}
			id="ingredient-name-{item.id}"
			class="h-11"
			bind:value={item.name}
			maxlength={120}
			placeholder="e.g. Chicken breast"
		/>
	</Field>
	<Field class="sm:col-span-2">
		<FieldLabel for="ingredient-quantity-{item.id}">Quantity</FieldLabel>
		<Input
			id="ingredient-quantity-{item.id}"
			class="h-11"
			type="number"
			inputmode="decimal"
			min="0"
			step="any"
			bind:value={item.quantity}
			onfocus={selectValue}
		/>
	</Field>
	<Field class="sm:col-span-2">
		<FieldLabel for="ingredient-unit-{item.id}">Unit</FieldLabel>
		<Input
			id="ingredient-unit-{item.id}"
			class="h-11"
			bind:value={item.unit}
			maxlength={40}
			placeholder="serving"
		/>
	</Field>
	{#each nutrition as { key, label } (key)}
		<Field>
			<FieldLabel for="ingredient-{key}-{item.id}">{label}</FieldLabel>
			<Input
				id="ingredient-{key}-{item.id}"
				class="h-11"
				type="number"
				inputmode="decimal"
				min="0"
				step="any"
				bind:value={item[key]}
				onfocus={selectValue}
			/>
		</Field>
	{/each}
	<Field class="col-span-2 sm:col-span-4">
		<FieldLabel for="ingredient-notes-{item.id}">Notes</FieldLabel>
		<Input
			id="ingredient-notes-{item.id}"
			class="h-11"
			bind:value={item.notes}
			maxlength={500}
			placeholder="Optional"
		/>
	</Field>
</div>
