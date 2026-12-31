import { type MealSource, refineMealEstimate } from './ai/meal-analysis';
import { type EditableMeal, editableEstimate, filledIngredients } from './draft';
import { EstimateRequest } from './estimate-request.svelte';

/** Lets the AI change a meal from a correction in the user's own words. */
export class MealRefinement {
	correction = $state('');
	/** What the AI changed for the last correction. */
	reply = $state('');
	readonly request = new EstimateRequest();

	/** Manual changes are part of the current meal, so the AI starts from them. */
	async refine(source: MealSource, meal: EditableMeal) {
		const correction = this.correction.trim();
		if (correction.length < 2 || this.request.running) return;
		const current = { mealName: meal.name, ingredients: filledIngredients(meal.ingredients) };
		const result = await this.request.run((signal) =>
			current.ingredients.length
				? refineMealEstimate(source, current, correction, signal)
				: Promise.reject(new Error('Add an ingredient first.'))
		);
		if (!result) return;
		Object.assign(meal, editableEstimate(result));
		this.correction = '';
		this.reply = result.reply;
	}

	clear() {
		this.correction = '';
		this.reply = '';
	}
}
