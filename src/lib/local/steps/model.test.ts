import { describe, expect, it } from 'vitest';
import { countedStepSource, knownStepSources } from './model';

const phone = { id: 'example.phone', name: 'Phone', count: 6_000 };
const watch = { id: 'example.watch', name: 'Watch', count: 4_000 };

describe('step sources', () => {
	it('counts the highest source, or the fixed source when it has data', () => {
		expect(countedStepSource([watch, phone], null)).toBe(phone);
		expect(countedStepSource([phone, watch], 'example.watch')).toBe(watch);
		expect(countedStepSource([phone], 'example.watch')).toBe(phone);
		expect(countedStepSource([], 'example.watch')).toBeUndefined();
	});

	it('breaks ties the same way in any order', () => {
		const tied = { ...watch, count: phone.count };
		expect(countedStepSource([tied, phone], null)).toBe(phone);
		expect(countedStepSource([phone, tied], null)).toBe(phone);
	});

	it('names sources by their newest label and tells equal labels apart', () => {
		const days = [
			{ sources: [{ id: 'app.a', name: 'Old phone' }] },
			{
				sources: [{ id: 'app.a', name: 'Phone' }, { id: 'app.b', name: 'Phone' }, watch]
			},
			{ sources: [{ id: watch.id, name: watch.id }] }
		];

		expect(knownStepSources(days, 'app.gone')).toEqual([
			{ id: 'app.gone', name: 'app.gone' },
			{ id: 'app.a', name: 'Phone (app.a)' },
			{ id: 'app.b', name: 'Phone (app.b)' },
			{ id: 'example.watch', name: 'Watch' }
		]);
	});
});
