import { describe, expect, it } from 'vitest';
import { filledIngredients, newIngredient, totalIngredients } from './draft';

describe('meal drafts', () => {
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
