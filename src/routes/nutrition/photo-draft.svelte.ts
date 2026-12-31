import type { NutritionPhoto } from '$lib/api-types';
import { MAX_MEAL_PHOTOS } from '$lib/local/nutrition/model';
import { isReadableImage } from './draft';
import { type EncodedPhoto, encodePhotoFile } from './photo-encoding';

const SUPPORTED_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_PHOTO_FILE_BYTES = 12 * 1024 * 1024;

/** A photo that was already saved has no sharp version left. */
type DraftPhoto = NutritionPhoto & { analysisDataUrl?: string };

/** Owns the ordered photos of one unsaved meal. */
export class PhotoDraft {
	items = $state.raw<DraftPhoto[]>([]);
	readingFiles = $state(false);
	notice = $state('');
	announcement = $state('');
	readonly full = $derived(this.items.length >= MAX_MEAL_PHOTOS);

	constructor(photos: NutritionPhoto[] = []) {
		this.items = photos;
	}

	add(photo: EncodedPhoto) {
		if (this.full) return;
		this.items = [...this.items, { id: crypto.randomUUID(), ...photo }];
		this.notice = '';
		this.announcement = `Photo added. ${this.items.length} of ${MAX_MEAL_PHOTOS}.`;
	}

	remove(id: string) {
		this.items = this.items.filter((photo) => photo.id !== id);
		this.notice = '';
		this.announcement = `Photo removed. ${this.items.length} of ${MAX_MEAL_PHOTOS}.`;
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
				this.add(await readPhoto(file));
			} catch (cause) {
				problems.push(cause instanceof Error ? cause.message : `Could not read ${file.name}.`);
			}
		}
		if (notAdded)
			problems.push(
				`A meal can have ${MAX_MEAL_PHOTOS} photos, so ${notAdded} ${notAdded === 1 ? 'was' : 'were'} not added.`
			);
		this.notice = problems.join(' ');
		this.readingFiles = false;
	}

	/** The sharpest version of every photo that can be read. */
	forAnalysis() {
		return this.items
			.map(({ analysisDataUrl, imageDataUrl }) => analysisDataUrl ?? imageDataUrl)
			.filter(isReadableImage);
	}

	forStorage(): NutritionPhoto[] {
		return this.items.map(({ id, imageDataUrl, thumbnailDataUrl }) => ({
			id,
			imageDataUrl,
			thumbnailDataUrl
		}));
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
