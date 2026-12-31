<script lang="ts">
import { tick, untrack } from 'svelte';
import { ChevronDown, Plus, Trash2 } from '@lucide/svelte';
import { Button } from '$lib/components/ui/button';
import { Pressable } from '$lib/components/ui/pressable';
import {
	type EditableIngredient,
	filledIngredients,
	ingredientLabel,
	newIngredient
} from '../draft';
import IngredientFields from './ingredientFields.svelte';

let { ingredients = $bindable() }: { ingredients: EditableIngredient[] } = $props();

/** One ingredient is edited at a time; a meal without any content starts with its first row open. */
let openId = $state(
	untrack(() => (filledIngredients(ingredients).length ? '' : (ingredients[0]?.id ?? '')))
);
let nameInput = $state<HTMLInputElement | null>(null);
let addButton = $state<HTMLElement | null>(null);
let list = $state<HTMLUListElement | null>(null);

async function add() {
	const item = newIngredient();
	ingredients = [...ingredients, item];
	openId = item.id;
	await tick();
	nameInput?.focus();
}

async function remove(id: string) {
	ingredients = ingredients.filter((item) => item.id !== id);
	openId = '';
	await tick();
	addButton?.focus();
}

async function close(id: string) {
	openId = '';
	await tick();
	list?.querySelector<HTMLElement>(`[aria-controls="ingredient-${id}"]`)?.focus();
}
</script>

<div>
	<h3 class="text-sm font-medium">Ingredients</h3>
	<ul bind:this={list} class="mt-1">
		{#each ingredients as item, index (item.id)}
			{@const open = openId === item.id}
			<li class={open ? 'my-1 rounded-3xl bg-(--text)/4 px-4 pb-4' : ''}>
				<Pressable
					class="min-h-14 w-full items-center gap-3 rounded-2xl py-2 text-left"
					aria-expanded={open}
					aria-controls="ingredient-{item.id}"
					onclick={() => (openId = open ? '' : item.id)}
				>
					<span class="min-w-0 flex-1">
						<span class="line-clamp-2 text-sm font-medium">{ingredientLabel(item, index)}</span>
						<span class="block truncate text-xs text-(--text-muted)">{item.quantity ?? 0} {item.unit}</span>
					</span>
					<span class="shrink-0 text-sm tabular-nums">{Math.round(Number(item.calories) || 0)} kcal</span>
					<ChevronDown
						class="size-4 shrink-0 text-(--text-muted) {open ? 'rotate-180' : ''}"
						aria-hidden="true"
					/>
				</Pressable>
				<div id="ingredient-{item.id}" class="space-y-4 pt-2" hidden={!open}>
					{#if open}
						<IngredientFields bind:item={ingredients[index]} bind:nameInput />
						<div class="flex justify-between gap-2">
							<Button profile="plain" tone="destructive" size="small" onclick={() => remove(item.id)}>
								<Trash2 class="mr-2 size-4" aria-hidden="true" /> Remove
							</Button>
							<Button profile="plain" size="small" onclick={() => close(item.id)}>Done</Button>
						</div>
					{/if}
				</div>
			</li>
		{:else}
			<li class="py-4 text-sm text-(--text-muted)">No ingredients yet.</li>
		{/each}
	</ul>
	<Button bind:ref={addButton} profile="plain" size="small" class="mt-2" onclick={add}>
		<Plus class="mr-2 size-4" aria-hidden="true" /> Add ingredient
	</Button>
</div>
