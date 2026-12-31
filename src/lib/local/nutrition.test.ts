import { describe, expect, it } from 'vitest';
import { createDefaultAppState } from './state';
import {
	MAX_NUTRITION_IMAGE_DATA_URL_LENGTH,
	createNutritionEntry,
	replaceNutritionEntry
} from './nutrition';

const imagePrefix = 'data:image/jpeg;base64,';

function meal(...images: unknown[]) {
	return [
		{
			name: 'Lunch',
			photos: images.map((imageDataUrl) => ({ imageDataUrl })),
			ingredients: [{ name: 'Rice', calories: 300 }]
		}
	];
}

function edit(photos: unknown[]) {
	return {
		date: '2026-03-20',
		time: '12:00',
		timeZoneOffset: 0,
		meals: [{ ...meal()[0], photos }]
	};
}

describe('nutrition image persistence', () => {
	it('stores a photo once without duplicating it into the thumbnail payload', () => {
		const imageDataUrl =
			imagePrefix + 'A'.repeat(MAX_NUTRITION_IMAGE_DATA_URL_LENGTH - imagePrefix.length);
		const entry = createNutritionEntry({ date: '2026-03-20', meals: meal(imageDataUrl) });
		const state = createDefaultAppState(new Date('2026-03-20T12:00:00.000Z'));
		state.nutrition.entries.push(entry);
		const serialized = JSON.stringify(state);

		expect(entry.thumbnail).toBe('');
		expect(entry.meals[0].photos).toMatchObject([{ imageDataUrl }]);
		expect(serialized.split(imageDataUrl)).toHaveLength(2);
		expect(serialized.length).toBeLessThan(MAX_NUTRITION_IMAGE_DATA_URL_LENGTH + 8 * 1024);
	});

	it.each([
		[
			'above the size limit',
			[imagePrefix + 'A'.repeat(MAX_NUTRITION_IMAGE_DATA_URL_LENGTH)],
			'too large'
		],
		['with an invalid format', ['data:image/gif;base64,YQ=='], 'Use a JPG, PNG, or WebP'],
		['without image data', [''], 'Use a JPG, PNG, or WebP'],
		['beyond the fourth', Array(5).fill(`${imagePrefix}YQ==`), 'at most 4 photos']
	])('rejects a photo %s instead of dropping it', (_case, images, message) => {
		expect(() => createNutritionEntry({ date: '2026-03-20', meals: meal(...images) })).toThrow(
			message
		);
	});

	it('keeps an unchanged stored photo that is above the limit or could not be read', () => {
		const large = imagePrefix + 'A'.repeat(MAX_NUTRITION_IMAGE_DATA_URL_LENGTH);
		const entry = createNutritionEntry({ date: '2026-03-20', meals: meal(`${imagePrefix}YQ==`) });
		const [photo] = entry.meals[0].photos;
		photo.imageDataUrl = large;
		const unread = { ...photo, imageDataUrl: `stored-media:${photo.id}` };

		expect(replaceNutritionEntry(entry, edit([photo])).meals[0].photos).toEqual([photo]);
		expect(replaceNutritionEntry(entry, edit([unread])).meals[0].photos).toEqual([photo]);
	});

	it('gives a photo a new id when its id is foreign or already used', () => {
		const imageDataUrl = `${imagePrefix}YQ==`;
		const entry = createNutritionEntry({ date: '2026-03-20', meals: meal(imageDataUrl) });
		const [photo] = entry.meals[0].photos;
		const foreign = { id: 'photo-of-another-meal', imageDataUrl };

		const ids = replaceNutritionEntry(entry, edit([photo, photo, foreign])).meals[0].photos.map(
			({ id }) => id
		);

		expect(ids[0]).toBe(photo.id);
		expect(new Set(ids).size).toBe(3);
		expect(ids).not.toContain('photo-of-another-meal');
	});

	it('clears emptied notes and keeps notes that were not sent', () => {
		const entry = createNutritionEntry({ date: '2026-03-20', notes: 'At home', meals: meal() });
		expect(replaceNutritionEntry(entry, { ...edit([]), notes: '' }).notes).toBe('');
		expect(replaceNutritionEntry(entry, edit([])).notes).toBe('At home');
	});
});
