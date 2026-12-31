import { localOperation } from '$lib/api';
import type { NutritionEntry, NutritionMeal } from '$lib/api-types';
import { submittedSnapshot } from '$lib/forms/draft';
import {
	clockTime,
	type EditableMeal,
	filledIngredients,
	MISSING_INGREDIENT
} from '../../../draft';
import { MealRefinement } from '../../../meal-refinement.svelte';
import { PhotoDraft } from '../../../photo-draft.svelte';

/** Owns the unsaved changes to one meal of an entry. */
export class MealEdit {
	meal: EditableMeal;
	readonly photos: PhotoDraft;
	readonly refinement = new MealRefinement();
	readonly busy = $derived.by(() => this.photos.readingFiles || this.refinement.request.running);

	constructor({ id, name, photos, ingredients }: NutritionMeal) {
		this.meal = $state(submittedSnapshot({ id, name, ingredients }));
		this.photos = new PhotoDraft(photos);
	}

	/** What a change is recognised by. A photo itself is large and never changes, so its id is enough. */
	get contents() {
		return { meal: this.meal, photos: this.photos.items.map(({ id }) => id) };
	}

	toSave() {
		const { id, name, ingredients } = this.meal;
		return {
			id,
			name: name.trim() || 'Meal',
			photos: this.photos.forStorage(),
			ingredients: filledIngredients(ingredients)
		};
	}
}

/** Owns the unsaved changes to one logged entry, which holds several meals in older data. */
export class EntryEdit {
	readonly id: string;
	name = $state('');
	date = $state('');
	time = $state('');
	notes = $state('');
	meals = $state.raw<MealEdit[]>([]);
	activity = $state<'idle' | 'saving' | 'saved' | 'deleting' | 'deleted'>('idle');
	problem = $state('');
	announcement = $state('');
	private readonly original: string;

	/** The log shows the name of the entry, so a single meal is edited under that name. */
	readonly single = $derived(this.meals.length === 1);
	readonly idle = $derived(this.activity === 'idle' && !this.meals.some(({ busy }) => busy));
	readonly changed = $derived.by(() => this.contents() !== this.original);
	readonly dirty = $derived(this.changed && this.activity === 'idle');

	constructor(entry: NutritionEntry) {
		this.id = entry.id;
		this.name = entry.name;
		this.date = entry.date;
		this.time = clockTime(new Date(entry.createdAt));
		this.notes = entry.notes;
		this.meals = entry.meals.map(
			(meal) => new MealEdit(entry.meals.length === 1 ? { ...meal, name: entry.name } : meal)
		);
		this.original = this.contents();
	}

	removeMeal(removed: MealEdit) {
		removed.refinement.request.cancel();
		this.meals = this.meals.filter((meal) => meal !== removed);
		if (this.single) this.meals[0].meal.name = this.name;
		this.announcement = 'Meal removed.';
	}

	canRefine({ photos }: MealEdit) {
		return photos.forAnalysis().length > 0 || this.notes.trim().length > 1;
	}

	async refine({ photos, meal, refinement }: MealEdit) {
		if (!this.idle) return;
		this.announcement = 'Updating the estimate.';
		await refinement.refine({ photos: photos.forAnalysis(), description: this.notes }, meal);
	}

	suspend() {
		for (const { refinement } of this.meals) refinement.request.suspend();
	}

	dispose() {
		for (const { refinement } of this.meals) refinement.request.cancel();
	}

	async save() {
		if (!this.idle || !this.changed) return false;
		const meals = this.meals.map((meal) => meal.toSave());
		if (!meals.some(({ ingredients }) => ingredients.length)) {
			this.problem = MISSING_INGREDIENT;
			return false;
		}
		const { date, time, notes } = this;
		const entry = {
			date,
			time,
			name: this.single ? meals[0].name : this.name.trim(),
			notes: notes.trim(),
			meals,
			timeZoneOffset: new Date(`${date}T${time}:00`).getTimezoneOffset()
		};
		return this.run('saving', 'saved', 'Could not save this meal. Try again.', () =>
			localOperation('updateNutritionEntry', { entryId: this.id, entry: submittedSnapshot(entry) })
		);
	}

	async delete() {
		if (!this.idle) return false;
		return this.run('deleting', 'deleted', 'Could not delete this meal. Try again.', () =>
			localOperation('deleteNutritionEntry', { entryId: this.id })
		);
	}

	private async run(
		during: 'saving' | 'deleting',
		done: 'saved' | 'deleted',
		fallback: string,
		mutate: () => Promise<unknown>
	) {
		this.problem = '';
		this.activity = during;
		try {
			await mutate();
			this.activity = done;
			return true;
		} catch (cause) {
			this.activity = 'idle';
			this.problem = cause instanceof Error ? cause.message : fallback;
			return false;
		}
	}

	private contents() {
		const { name, date, time, notes } = this;
		return JSON.stringify([name, date, time, notes, this.meals.map(({ contents }) => contents)]);
	}
}
