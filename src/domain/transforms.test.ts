import { CalendarDate } from '@internationalized/date';
import { describe, expect, it } from 'vitest';
import { parseScreenTimePayload } from '$lib/local/native/screen-time';
import { parseHealthConnectPayload } from '$lib/local/native/steps';
import { type LocalDayRange, toLocalDayRange } from './day-ranges';
import { APP_PACKAGE, buildScreenTimePayload, type NativeUsageStats } from './screen-time';
import { buildSleepPayload } from './sleep';
import { buildStepsPayload, type StepRecord } from './steps';

const timestamp = new Date('2025-11-03T12:00:00.000Z');
const appVersion = '1.2.3';

describe('steps payload transformation', () => {
	const newYork = (month: number, day: number) =>
		toLocalDayRange(new CalendarDate(2025, month, day), 'America/New_York');

	it('keeps phone and watch apart in one local-midnight daily snapshot', () => {
		const payload = buildStepsPayload(
			[
				record('phone', 4_000, '2025-11-02T14:00:00Z', '2025-11-02T15:00:00Z', 'Example Phone'),
				record('watch', 4_500, '2025-11-02T14:00:00Z', '2025-11-02T15:00:00Z', 'Example Watch')
			],
			[newYork(11, 2)],
			timestamp,
			appVersion
		);

		expect(parseHealthConnectPayload(payload)).toEqual(payload);
		expect(payload).toEqual({
			timestamp: timestamp.toISOString(),
			app_version: appVersion,
			steps: [
				{
					start_time: '2025-11-02T04:00:00.000Z',
					end_time: '2025-11-03T05:00:00.000Z',
					sources: [
						{ id: 'phone', name: 'Example Phone', count: 4_000 },
						{ id: 'watch', name: 'Example Watch', count: 4_500 }
					]
				}
			]
		});
	});

	it('counts overlapping records of one source once at the highest rate', () => {
		// 100 steps a minute for an hour, and 150 a minute from halfway until 30 minutes later.
		const records = [
			record('app', 6_000, '2025-11-03T08:00:00Z', '2025-11-03T09:00:00Z', 'Phone'),
			record('app', 9_000, '2025-11-03T08:30:00Z', '2025-11-03T09:30:00Z', 'Watch'),
			record('app', 100, '2025-11-03T10:00:00Z', '2025-11-03T10:01:00Z'),
			record('app', 100, '2025-11-03T10:00:00Z', '2025-11-03T10:01:00Z')
		];

		expect(sources(records, [newYork(11, 3)])).toEqual([
			[{ id: 'app', name: 'Watch', count: 3_000 + 9_000 + 100 }]
		]);
		expect(sources(records.toReversed(), [newYork(11, 3)])).toEqual(
			sources(records, [newYork(11, 3)])
		);
	});

	it('splits records at midnight and rounds only the day total', () => {
		const midnight = [
			record('app', 90, '2025-11-04T04:30:00Z', '2025-11-04T06:00:00Z'),
			...Array.from({ length: 3 }, (_, index) =>
				record('app', 1, `2025-11-04T0${index}:00:00Z`, `2025-11-04T0${index}:30:00Z`)
			),
			record('other', 1, '2025-11-04T04:40:00Z', '2025-11-04T05:20:00Z'),
			record('other', 1, '2025-11-05T04:40:00Z', '2025-11-05T05:20:00Z')
		];

		// The other source has half a step on both sides of the day, so together one.
		expect(sources(midnight, [newYork(11, 3), newYork(11, 4)])).toEqual([
			[
				{ id: 'app', name: 'app', count: 33 },
				{ id: 'other', name: 'other', count: 1 }
			],
			[
				{ id: 'app', name: 'app', count: 60 },
				{ id: 'other', name: 'other', count: 1 }
			]
		]);
	});

	it.each([
		['25-hour', 11, 2, '2025-11-02T04:00:00Z', '2025-11-04T05:00:00Z', 4_900, [2_500, 2_400]],
		['23-hour', 3, 9, '2025-03-09T05:00:00Z', '2025-03-11T04:00:00Z', 4_700, [2_300, 2_400]]
	] as const)('splits by real time on a %s day', (_name, month, day, start, end, steps, counts) => {
		const days = [newYork(month, day), newYork(month, day + 1)];

		expect(
			sources([record('app', steps, start, end)], days).map(([source]) => source.count)
		).toEqual(counts);
	});

	it('ends only the current local day at the collection instant', () => {
		const payload = buildStepsPayload([], [newYork(11, 2), newYork(11, 3)], timestamp, appVersion);

		expect(payload.steps.map(({ end_time }) => end_time)).toEqual([
			'2025-11-03T05:00:00.000Z',
			timestamp.toISOString()
		]);
	});

	it.each([
		record('app', 1.5, '2025-11-03T08:00:00Z', '2025-11-03T09:00:00Z'),
		record('app', 1, '2025-11-03T09:00:00Z', '2025-11-03T08:00:00Z'),
		record('', 1, '2025-11-03T08:00:00Z', '2025-11-03T09:00:00Z')
	])('rejects an invalid record instead of weakening the daily value', (invalid) => {
		expect(() => sources([invalid], [newYork(11, 3)])).toThrow();
	});

	function sources(records: StepRecord[], days: LocalDayRange[]) {
		return buildStepsPayload(records, days, timestamp, appVersion).steps.map((day) => day.sources);
	}

	function record(
		sourceId: string,
		value: number,
		startDate: string,
		endDate: string,
		sourceName = sourceId
	): StepRecord {
		return { sourceId, sourceName, value, startDate, endDate };
	}
});

describe('sleep payload transformation', () => {
	const days = [toLocalDayRange(new CalendarDate(2025, 11, 2), 'UTC')];

	it('preserves detailed foreground intervals, labels, and screen-interactive events', () => {
		const payload = buildSleepPayload(
			{
				activityIntervals: [
					{
						packageName: 'com.example.social',
						startTime: Date.parse('2025-11-02T22:30:00.000Z'),
						endTime: Date.parse('2025-11-02T22:35:01.000Z')
					},
					{
						packageName: APP_PACKAGE,
						startTime: Date.parse('2025-11-02T23:00:00.000Z'),
						endTime: Date.parse('2025-11-02T23:01:00.000Z')
					}
				],
				screenInteractive: [Date.parse('2025-11-02T22:45:00.000Z')],
				appLabels: { 'com.example.social': 'Social' }
			},
			days,
			timestamp,
			appVersion
		);

		expect(payload).toEqual({
			timestamp: timestamp.toISOString(),
			app_version: appVersion,
			source: 'usage_events',
			dates: ['2025-11-02'],
			activity_intervals: [
				{
					package: 'com.example.social',
					name: 'Social',
					start_time: '2025-11-02T22:30:00.000Z',
					end_time: '2025-11-02T22:35:01.000Z'
				}
			],
			screen_interactive: ['2025-11-02T22:45:00.000Z']
		});
	});

	it('rejects invalid native activity intervals', () => {
		expect(() =>
			buildSleepPayload(
				{
					activityIntervals: [{ packageName: 'app', startTime: 200, endTime: 100 }],
					screenInteractive: []
				},
				days,
				timestamp,
				appVersion
			)
		).toThrow();
	});
});

describe('screen-time payload transformation', () => {
	const range = toLocalDayRange(new CalendarDate(2025, 11, 2), 'UTC');

	it('limits apps while calculating the total from every valid app', () => {
		const stats = Object.fromEntries(
			Array.from({ length: 105 }, (_, index) => {
				const packageName = `com.example.app${String(index).padStart(3, '0')}`;
				return [packageName, usage(packageName, 60_000)];
			})
		);
		stats[APP_PACKAGE] = usage(APP_PACKAGE, 12 * 60 * 60_000);
		stats['com.example.too-short'] = usage('com.example.too-short', 29_000);
		const payload = buildScreenTimePayload([{ range, stats }], timestamp, appVersion);
		const day = payload.screen_time[0];

		expect(parseScreenTimePayload(payload)).toEqual(payload);
		expect(day.total_screen_time_minutes).toBe(105);
		expect(day.apps).toHaveLength(100);
		expect(day.apps[0]).toMatchObject({
			package: 'com.example.app000',
			name: 'com.example.app000',
			minutes: 1
		});
		expect(day.apps.some((app) => app.package === APP_PACKAGE)).toBe(false);
		expect(day.apps.some((app) => app.package === 'com.example.too-short')).toBe(false);
	});

	it('uses Android labels and falls back to packages when unavailable', () => {
		const payload = buildScreenTimePayload(
			[
				{
					range,
					stats: {
						browser: usage('com.example.browser', 60_000),
						unknown: usage('com.example.unknown', 60_000)
					},
					appLabels: { 'com.example.browser': 'Browser' }
				}
			],
			timestamp,
			appVersion
		);

		expect(payload.screen_time[0].apps).toMatchObject([
			{ package: 'com.example.browser', name: 'Browser' },
			{ package: 'com.example.unknown', name: 'com.example.unknown' }
		]);
	});

	it('keeps a 255-character package with a safe 120-character fallback label', () => {
		const packageName = `com.example.${'a'.repeat(243)}`;
		const payload = buildScreenTimePayload(
			[{ range, stats: { long: usage(packageName, 60_000) } }],
			timestamp,
			appVersion
		);
		const app = payload.screen_time[0].apps[0];

		expect(packageName).toHaveLength(255);
		expect(app.package).toBe(packageName);
		expect(app.name).toHaveLength(120);
		expect(parseScreenTimePayload(payload)).toEqual(payload);
	});

	it('rejects app minutes above the daily maximum instead of clamping', () => {
		expect(() =>
			buildScreenTimePayload(
				[{ range, stats: { invalid: usage('com.example.invalid', 1_441 * 60_000) } }],
				timestamp,
				appVersion
			)
		).toThrow();
	});

	it('rejects a day total above the daily maximum instead of clamping', () => {
		const stats = {
			first: usage('com.example.first', 800 * 60_000),
			second: usage('com.example.second', 800 * 60_000)
		};

		expect(() => buildScreenTimePayload([{ range, stats }], timestamp, appVersion)).toThrow();
	});
});

function usage(packageName: string, totalTimeInForeground: number): NativeUsageStats {
	return {
		packageName,
		totalTimeInForeground,
		lastTimeUsed: Date.parse('2025-11-02T18:00:00.000Z')
	};
}
