import type { NutritionPhoto } from '$lib/api-types';
import { fullDateLabel } from '$lib/dateFormatting';
import { todayIso } from '$lib/utils';
import type { AIResult } from './ai/meal-analysis';

export const MISSING_INGREDIENT = 'Add an ingredient with a name or calories first.';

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
	ingredients: EditableIngredient[];
};

/** A photo whose bytes could not be read has a reference instead of an image. */
export function isReadableImage(value: string) {
	return value.startsWith('data:image/');
}

/** The largest version of a photo that can be shown, or nothing when it cannot be read. */
export function visibleImage({ imageDataUrl, thumbnailDataUrl }: NutritionPhoto) {
	return [imageDataUrl, thumbnailDataUrl].find(isReadableImage);
}

export function clockTime(value: Date) {
	return `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`;
}

export function dateTimeLabel(date: string, time: string) {
	const day = date === todayIso() ? 'Today' : fullDateLabel(date);
	const clock = new Date(`2000-01-01T${time}`).toLocaleTimeString('en-US', {
		hour: 'numeric',
		minute: '2-digit'
	});
	return `${day}, ${clock}`;
}

/** The part of a meal that an estimate replaces. */
export function editableEstimate({ mealName, ingredients }: AIResult) {
	return {
		name: mealName,
		ingredients: ingredients.map((item) => ({ id: crypto.randomUUID(), ...item }))
	};
}

export function newMeal(name = ''): EditableMeal {
	return { id: crypto.randomUUID(), name, ingredients: [newIngredient()] };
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
