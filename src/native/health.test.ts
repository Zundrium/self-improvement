import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StepsPayload } from '../domain/payloads';
import { createNativeTrackerJobs } from './jobs';

type Query = { startDate: string; endDate: string; limit?: number };

const mocks = vi.hoisted(() => ({ readSamples: vi.fn(), checkAuthorization: vi.fn() }));

vi.mock('@capgo/capacitor-health', () => ({ Health: mocks }));
vi.mock('./platform', () => ({ requireNativeAndroid: () => undefined }));
vi.mock('./app', () => ({ getAppVersion: async () => '1.0.0' }));

const now = new Date('2026-03-20T12:00:00.000Z');

describe('Health Connect step collection', () => {
	beforeEach(() => {
		mocks.readSamples.mockReset();
	});

	it('reads every record of the rolling seven days, including one from before midnight', async () => {
		const minutes = Array.from({ length: 250 }, (_, index) => ({
			value: 10,
			startDate: new Date(Date.parse('2026-03-20T00:00:00Z') + index * 60_000).toISOString(),
			endDate: new Date(Date.parse('2026-03-20T00:01:00Z') + index * 60_000).toISOString(),
			sourceId: 'example.phone',
			sourceName: 'Example Phone'
		}));
		const crossing = {
			...minutes[0],
			value: 100,
			startDate: '2026-03-13T23:00:00Z',
			endDate: '2026-03-14T01:00:00Z'
		};
		mocks.readSamples.mockImplementation(async ({ startDate, endDate, limit = 100 }: Query) => {
			const samples = [crossing, ...minutes].filter(
				(sample) => sample.startDate >= startDate && sample.startDate < endDate
			);
			return { samples: limit ? samples.slice(-limit) : samples };
		});

		const { steps } = (await createNativeTrackerJobs().steps.collect(
			{ timeZone: 'UTC' },
			now,
			false
		)) as StepsPayload;

		expect(steps).toHaveLength(7);
		expect(steps[0]).toMatchObject({
			start_time: '2026-03-14T00:00:00.000Z',
			sources: [{ count: 50 }]
		});
		expect(steps[6].sources).toEqual([
			{ id: 'example.phone', name: 'Example Phone', count: 2_500 }
		]);
		expect(mocks.readSamples).toHaveBeenCalledOnce();
	});

	it.each([
		{ historyAccessAuthorized: true, days: 365, first: '2025-03-21', from: '2025-03-20' },
		{ historyAccessAuthorized: false, days: 29, first: '2026-02-20', from: '2026-02-19' }
	])('reads $days days of history', async ({ historyAccessAuthorized, days, first, from }) => {
		mocks.checkAuthorization.mockResolvedValue({ historyAccessAuthorized });
		mocks.readSamples.mockResolvedValue({ samples: [] });

		const { steps } = (await createNativeTrackerJobs().steps.collect(
			{ timeZone: 'UTC' },
			now,
			true
		)) as StepsPayload;

		expect(new Set(steps.map(({ start_time }) => start_time)).size).toBe(days);
		expect(steps[0].start_time).toBe(`${first}T00:00:00.000Z`);
		expect(steps.at(-1)?.end_time).toBe(now.toISOString());
		expect(mocks.readSamples.mock.calls[0][0].startDate).toBe(`${from}T00:00:00.000Z`);
		expect(mocks.readSamples.mock.lastCall?.[0].endDate).toBe(now.toISOString());
	});

	it('reports a rejected read as a permission failure', async () => {
		mocks.readSamples.mockRejectedValue(new Error('Permission denied for steps'));

		await expect(
			createNativeTrackerJobs().steps.collect({ timeZone: 'UTC' }, now, false)
		).rejects.toMatchObject({ category: 'permission' });
	});
});
