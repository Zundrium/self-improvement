import type { NutritionEntry, NutritionPhoto } from '$lib/api-types';
import { submittedSnapshot } from '$lib/forms/draft';

export type EditableIngredient = {
	id: string;
	name: string;
	quantity: number;
	unit: string;
	calories: number;
	proteinG: number;
	carbsG: number;
	fatG: number;
	notes: string;
};

export type EditableMeal = {
	id: string;
	name: string;
	photos: NutritionPhoto[];
	ingredients: EditableIngredient[];
};

export type EntryDraft = {
	date: string;
	time: string;
	name: string;
	notes: string;
	meals: EditableMeal[];
};

export function draftFromEntry(entry: NutritionEntry): EntryDraft {
	const createdAt = new Date(entry.createdAt);
	return {
		date: entry.date,
		time: `${String(createdAt.getHours()).padStart(2, '0')}:${String(createdAt.getMinutes()).padStart(2, '0')}`,
		name: entry.name,
		notes: entry.notes,
		meals: submittedSnapshot(entry.meals)
	};
}

export function newMeal(name = ''): EditableMeal {
	return { id: crypto.randomUUID(), name, photos: [], ingredients: [newIngredient()] };
}

export function newIngredient(): EditableIngredient {
	return {
		id: crypto.randomUUID(),
		name: '',
		quantity: 1,
		unit: 'serving',
		calories: 0,
		proteinG: 0,
		carbsG: 0,
		fatG: 0,
		notes: ''
	};
}

export function ingredientLabel(item: EditableIngredient, index: number) {
	return item.name.trim() || `Ingredient ${index + 1}`;
}

/** Leaves out untouched rows and names the others, because storage drops ingredients without a name. */
export function filledIngredients(items: EditableIngredient[]): EditableIngredient[] {
	return items
		.map((item, index) => ({ item, name: ingredientLabel(item, index) }))
		.filter(({ item }) => item.name.trim() || hasNutrition(item))
		.map(({ item, name }) => ({ ...item, name }));
}

export function totalIngredients(items: EditableIngredient[]) {
	return items.reduce(
		(total, item) => ({
			calories: total.calories + amount(item.calories),
			proteinG: total.proteinG + amount(item.proteinG),
			carbsG: total.carbsG + amount(item.carbsG),
			fatG: total.fatG + amount(item.fatG)
		}),
		{ calories: 0, proteinG: 0, carbsG: 0, fatG: 0 }
	);
}

function hasNutrition({ calories, proteinG, carbsG, fatG }: EditableIngredient) {
	return [calories, proteinG, carbsG, fatG].some((value) => amount(value) > 0);
}

/** An emptied number field has no value. */
function amount(value: number) {
	return Math.max(0, Number(value) || 0);
}

export function snapshotDraft(draft: EntryDraft): EntryDraft {
	return submittedSnapshot(draft);
}

export function draftFingerprint(draft: EntryDraft) {
	return JSON.stringify(draft);
}
