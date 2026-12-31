import { localOperation } from '$lib/api';
import { submittedSnapshot } from '$lib/forms/draft';
import { analyzeMeal } from '../ai/meal-analysis';
import {
	clockTime,
	type EditableMeal,
	editableEstimate,
	filledIngredients,
	MISSING_INGREDIENT,
	newMeal
} from '../draft';
import { EstimateRequest } from '../estimate-request.svelte';
import { MealRefinement } from '../meal-refinement.svelte';
import { PhotoDraft } from '../photo-draft.svelte';

/** Owns one unsaved meal: its photos and details, the AI estimate and the edits on top of it. */
export class MealDraft {
	readonly photos = new PhotoDraft();
	readonly estimation = new EstimateRequest();
	readonly refinement = new MealRefinement();
	details = $state('');
	meal = $state<EditableMeal | null>(null);
	/** Only a meal that came from the AI can be corrected by the AI. */
	estimated = $state(false);
	date = $state('');
	time = $state('');
	view = $state<'compose' | 'review'>('compose');
	saving = $state<'idle' | 'saving' | 'saved'>('idle');
	saveProblem = $state('');
	announcement = $state('');
	private baseline = $state('');

	readonly idle = $derived(
		this.saving === 'idle' && !this.estimation.running && !this.refinement.request.running
	);
	readonly hasSource = $derived(this.photos.items.length > 0 || this.details.trim().length > 1);
	readonly edited = $derived(this.meal !== null && JSON.stringify(this.meal) !== this.baseline);
	readonly dirty = $derived(
		this.saving === 'idle' &&
			(this.photos.items.length > 0 || this.details.trim() !== '' || this.estimated || this.edited)
	);

	constructor(date: string) {
		this.date = date;
	}

	async estimate() {
		if (!this.hasSource || !this.idle) return;
		this.announcement = 'Estimating your meal.';
		const result = await this.estimation.run((signal) => analyzeMeal(this.source(), signal));
		if (!result) return;
		this.estimated = true;
		this.refinement.clear();
		this.openMeal({ id: crypto.randomUUID(), ...editableEstimate(result) });
		this.announcement = 'Estimate ready.';
	}

	async refine() {
		if (!this.meal || !this.idle) return;
		this.saveProblem = '';
		this.announcement = 'Updating the estimate.';
		await this.refinement.refine(this.source(), this.meal);
	}

	cancelRequest() {
		if (!this.estimation.running && !this.refinement.request.running) return;
		this.dispose();
		this.announcement = 'Cancelled. Nothing was lost.';
	}

	suspend() {
		this.estimation.suspend();
		this.refinement.request.suspend();
	}

	enterManually() {
		this.cancelRequest();
		this.estimated = false;
		this.openMeal(newMeal());
	}

	show(view: 'compose' | 'review') {
		this.estimation.problem = null;
		this.refinement.request.problem = null;
		this.saveProblem = '';
		this.view = view;
	}

	async save() {
		if (!this.meal || !this.idle) return false;
		const ingredients = filledIngredients(this.meal.ingredients);
		if (!ingredients.length) {
			this.saveProblem = MISSING_INGREDIENT;
			return false;
		}
		this.saveProblem = '';
		this.refinement.request.problem = null;
		this.saving = 'saving';
		const { date, time } = this;
		const name = this.meal.name.trim() || 'Meal';
		try {
			await localOperation(
				'createNutritionEntry',
				submittedSnapshot({
					date,
					time,
					name,
					notes: this.details.trim(),
					meals: [
						{
							name,
							photos: this.photos.forStorage().map(({ id: _id, ...photo }) => photo),
							ingredients
						}
					],
					timeZoneOffset: new Date(`${date}T${time}:00`).getTimezoneOffset()
				})
			);
			this.saving = 'saved';
			return true;
		} catch (cause) {
			this.saving = 'idle';
			this.saveProblem =
				cause instanceof Error ? cause.message : 'Could not save this meal. Try again.';
			return false;
		}
	}

	dispose() {
		this.estimation.cancel();
		this.refinement.request.cancel();
	}

	private source() {
		return { photos: this.photos.forAnalysis(), description: this.details };
	}

	private openMeal(meal: EditableMeal) {
		if (!this.time) this.time = clockTime(new Date());
		this.meal = meal;
		this.baseline = JSON.stringify(meal);
		this.show('review');
	}
}
