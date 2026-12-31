import { localOperation } from '$lib/api';
import { submittedSnapshot } from '$lib/forms/draft';
import { MAX_MEAL_PHOTOS } from '$lib/local/nutrition/model';
import {
	type AIResult,
	analyzeMeal,
	MissingApiKeyError,
	refineMealEstimate
} from '../ai/meal-analysis';
import { type EditableMeal, filledIngredients, newMeal } from '../draft';
import { RequestLifetime, requestError, withAbort } from '../workflow';
import { type EncodedPhoto, encodePhotoFile } from './photo-encoding';

const SUPPORTED_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_PHOTO_FILE_BYTES = 12 * 1024 * 1024;

export type DraftPhoto = EncodedPhoto & { id: string };
export type MealProblem = {
	during: 'estimating' | 'refining' | 'saving';
	message: string;
	needsKey?: boolean;
};

/** Owns one unsaved meal: its photos and details, the AI estimate and the edits on top of it. */
export class MealDraft {
	photos = $state.raw<DraftPhoto[]>([]);
	details = $state('');
	meal = $state<EditableMeal | null>(null);
	/** Only a meal that came from the AI can be corrected by the AI. */
	estimated = $state(false);
	date = $state('');
	time = $state('');
	correction = $state('');
	/** What the AI changed for the last correction. */
	reply = $state('');
	view = $state<'compose' | 'review'>('compose');
	activity = $state<'idle' | 'estimating' | 'refining' | 'saving' | 'saved'>('idle');
	readingFiles = $state(false);
	photoNotice = $state('');
	problem = $state.raw<MealProblem | null>(null);
	announcement = $state('');
	private baseline = $state('');
	private readonly requests = new RequestLifetime();

	readonly full = $derived(this.photos.length >= MAX_MEAL_PHOTOS);
	readonly hasSource = $derived(this.photos.length > 0 || this.details.trim().length > 1);
	readonly edited = $derived(this.meal !== null && JSON.stringify(this.meal) !== this.baseline);
	readonly dirty = $derived(
		this.activity !== 'saving' &&
			this.activity !== 'saved' &&
			(this.photos.length > 0 || this.details.trim() !== '' || this.estimated || this.edited)
	);

	constructor(date: string) {
		this.date = date;
	}

	addPhoto(photo: EncodedPhoto) {
		if (this.full) return;
		this.photos = [...this.photos, { id: crypto.randomUUID(), ...photo }];
		this.photoNotice = '';
		this.announcement = `Photo added. ${this.photos.length} of ${MAX_MEAL_PHOTOS}.`;
	}

	removePhoto(id: string) {
		this.photos = this.photos.filter((photo) => photo.id !== id);
		this.photoNotice = '';
		this.announcement = `Photo removed. ${this.photos.length} of ${MAX_MEAL_PHOTOS}.`;
	}

	/** Adds the files that fit and can be read, and explains the others. */
	async addFiles(files: File[]) {
		if (this.readingFiles) return;
		this.readingFiles = true;
		const problems: string[] = [];
		let notAdded = 0;
		for (const file of files) {
			if (this.full) {
				notAdded += 1;
				continue;
			}
			try {
				this.addPhoto(await readPhoto(file));
			} catch (cause) {
				problems.push(cause instanceof Error ? cause.message : `Could not read ${file.name}.`);
			}
		}
		if (notAdded)
			problems.push(
				`A meal can have ${MAX_MEAL_PHOTOS} photos, so ${notAdded} ${notAdded === 1 ? 'was' : 'were'} not added.`
			);
		this.photoNotice = problems.join(' ');
		this.readingFiles = false;
	}

	async estimate() {
		if (!this.hasSource || this.activity !== 'idle') return;
		this.announcement = 'Estimating your meal.';
		const result = await this.request('estimating', (signal) => analyzeMeal(this.source(), signal));
		if (!result) return;
		this.estimated = true;
		this.correction = '';
		this.reply = '';
		this.openMeal(editableMeal(result));
		this.announcement = 'Estimate ready.';
	}

	/** Manual changes are part of the current meal, so the AI starts from them. */
	async refine() {
		const correction = this.correction.trim();
		if (!this.meal || correction.length < 2 || this.activity !== 'idle') return;
		const current = {
			mealName: this.meal.name,
			ingredients: filledIngredients(this.meal.ingredients)
		};
		this.announcement = 'Updating the estimate.';
		const result = await this.request('refining', (signal) =>
			current.ingredients.length
				? refineMealEstimate(this.source(), current, correction, signal)
				: Promise.reject(new Error('Add an ingredient first, or go back and estimate again.'))
		);
		if (!result) return;
		this.meal = editableMeal(result);
		this.correction = '';
		this.reply = result.reply;
	}

	cancelRequest() {
		if (this.activity !== 'estimating' && this.activity !== 'refining') return;
		this.requests.cancel();
		this.activity = 'idle';
		this.announcement = 'Cancelled. Nothing was lost.';
	}

	/** The system may freeze a hidden page, so a request is stopped instead of left hanging. */
	suspend() {
		if (this.activity !== 'estimating' && this.activity !== 'refining') return;
		const during = this.activity;
		this.cancelRequest();
		this.problem = { during, message: 'This stopped because you left the app. Please try again.' };
	}

	enterManually() {
		this.cancelRequest();
		this.estimated = false;
		this.openMeal(newMeal());
	}

	show(view: 'compose' | 'review') {
		this.problem = null;
		this.view = view;
	}

	async save() {
		if (!this.meal || this.activity !== 'idle') return false;
		const ingredients = filledIngredients(this.meal.ingredients);
		if (!ingredients.length) {
			this.problem = {
				during: 'saving',
				message: 'Add an ingredient with a name or calories first.'
			};
			return false;
		}
		this.problem = null;
		this.activity = 'saving';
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
					meals: [{ name, photos: this.storedPhotos(), ingredients }],
					timeZoneOffset: new Date(`${date}T${time}:00`).getTimezoneOffset()
				})
			);
			this.activity = 'saved';
			return true;
		} catch (cause) {
			this.activity = 'idle';
			this.problem = {
				during: 'saving',
				message: cause instanceof Error ? cause.message : 'Could not save this meal. Try again.'
			};
			return false;
		}
	}

	dispose() {
		this.requests.cancel();
	}

	private source() {
		return {
			photos: this.photos.map(({ analysisDataUrl }) => analysisDataUrl),
			description: this.details
		};
	}

	private storedPhotos() {
		return this.photos.map(({ imageDataUrl, thumbnailDataUrl }) => ({
			imageDataUrl,
			thumbnailDataUrl
		}));
	}

	private openMeal(meal: EditableMeal) {
		if (!this.time) this.time = currentTime();
		this.meal = meal;
		this.baseline = JSON.stringify(meal);
		this.show('review');
	}

	private async request<T>(
		activity: 'estimating' | 'refining',
		run: (signal: AbortSignal) => Promise<T>
	) {
		this.problem = null;
		this.activity = activity;
		const request = this.requests.begin();
		try {
			const result = await withAbort(run(request.signal), request.signal);
			return this.requests.isCurrent(request.id) ? result : undefined;
		} catch (cause) {
			if (this.requests.isCurrent(request.id))
				this.problem = {
					during: activity,
					message: requestError(cause, 'The estimate failed. Please try again.'),
					needsKey: cause instanceof MissingApiKeyError
				};
		} finally {
			request.finish();
			if (this.requests.isCurrent(request.id)) this.activity = 'idle';
		}
	}
}

async function readPhoto(file: File) {
	if (!SUPPORTED_IMAGE_TYPES.includes(file.type))
		throw new Error(`${file.name} is not a JPG, PNG or WebP photo.`);
	if (file.size > MAX_PHOTO_FILE_BYTES) throw new Error(`${file.name} is larger than 12 MB.`);
	try {
		return await encodePhotoFile(file);
	} catch {
		throw new Error(`Could not read ${file.name}.`);
	}
}

function editableMeal({ mealName, ingredients }: AIResult): EditableMeal {
	return {
		id: crypto.randomUUID(),
		name: mealName,
		photos: [],
		ingredients: ingredients.map((item) => ({ id: crypto.randomUUID(), ...item }))
	};
}

function currentTime() {
	const now = new Date();
	return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}
