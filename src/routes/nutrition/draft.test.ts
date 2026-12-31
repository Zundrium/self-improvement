import { describe, expect, it } from 'vitest';
import {
	draftFingerprint,
	type EntryDraft,
	filledIngredients,
	newIngredient,
	snapshotDraft,
	totalIngredients
} from './draft';

describe('nutrition entry drafts', () => {
	it('freezes the submitted payload while later edits remain in the draft', () => {
		const draft: EntryDraft = {
			date: '2026-09-05',
			time: '12:00',
			name: 'Lunch',
			notes: '',
			meals: []
		};
		const submitted = snapshotDraft(draft);
		draft.notes = 'edited while saving';
		expect(submitted.notes).toBe('');
		expect(draftFingerprint(draft)).not.toBe(draftFingerprint(submitted));
	});

	it('drops untouched ingredients and names the ones that only have nutrition', () => {
		const items = [
			{ ...newIngredient(), name: 'Rice' },
			newIngredient(),
			{ ...newIngredient(), calories: 50 }
		];
		expect(filledIngredients(items).map(({ name }) => name)).toEqual(['Rice', 'Ingredient 3']);
	});

	it('counts emptied and negative numbers as zero', () => {
		const items = [
			{ ...newIngredient(), calories: 100, proteinG: null as unknown as number },
			{ ...newIngredient(), calories: -20, proteinG: 4 }
		];
		expect(totalIngredients(items)).toMatchObject({ calories: 100, proteinG: 4 });
	});
});
