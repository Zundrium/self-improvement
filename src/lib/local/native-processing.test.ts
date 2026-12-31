import 'fake-indexeddb/auto';
import { afterAll, describe, expect, it } from 'vitest';
import type { SleepPayload, StepsPayload } from '$domain/payloads';
import {
	calculateBedtimeAdherence,
	ingestNativePayload,
	nativeDataRevision,
	processNativePayload
} from './native-processing';
import { createDefaultAppState, localAppStore } from './state';

const context = { timeZone: 'UTC' };

describe('local native processing', () => {
	it('uses selected packages, a four-hour window, and a strict over-300-second failure', () => {
		const base = sleepPayload('2026-03-21T03:00:00.000Z', '2026-03-20T22:35:00.000Z');
		const passing = calculateBedtimeAdherence({
			date: '2026-03-20',
			bedtime: '22:30',
			timeZone: 'UTC',
			payload: base,
			trackedPackages: new Set(['selected.app'])
		});
		const failing = calculateBedtimeAdherence({
			date: '2026-03-20',
			bedtime: '22:30',
			timeZone: 'UTC',
			payload: sleepPayload('2026-03-21T03:00:00.000Z', '2026-03-20T22:35:01.000Z'),
			trackedPackages: new Set(['selected.app'])
		});

		expect(passing).toMatchObject({
			windowStartAt: '2026-03-20T22:30:00.000Z',
			windowEndAt: '2026-03-21T02:30:00.000Z',
			lateUsageSeconds: 300,
			status: 'pass'
		});
		expect(passing.violatingApps.map(({ package: packageName }) => packageName)).toEqual([
			'selected.app'
		]);
		expect(failing).toMatchObject({ lateUsageSeconds: 301, status: 'fail' });
	});

	it('accepts and retains a seven-day step payload', () => {
		const state = createDefaultAppState(new Date('2026-03-20T12:00:00.000Z'));
		const dates = ['14', '15', '16', '17', '18', '19', '20'];
		const payload: StepsPayload = {
			timestamp: '2026-03-20T12:00:00.000Z',
			app_version: '1.0.0',
			steps: dates.map((day, index) => ({
				start_time: `2026-03-${day}T00:00:00.000Z`,
				end_time:
					day === '20'
						? '2026-03-20T12:00:00.000Z'
						: `2026-03-${String(Number(day) + 1).padStart(2, '0')}T00:00:00.000Z`,
				sources: [{ id: 'example.phone', name: 'Phone', count: (index + 1) * 1_000 }]
			}))
		};

		processNativePayload(state, 'steps', context, payload);

		expect(state.steps.days).toHaveLength(7);
		expect(state.steps.days.at(-1)).toMatchObject({ date: '2026-03-20', count: 7_000 });
	});

	it('adds a year of steps without clearing old days that Health Connect lost', () => {
		const state = createDefaultAppState(new Date('2026-03-20T12:00:00.000Z'));
		state.steps.days = [
			{ date: '2025-06-01', count: 6_000, sourceEndAt: '2025-06-02T00:00:00.000Z', sources: [] }
		];
		const day = (date: string, end: string, count?: number) => ({
			start_time: `${date}T00:00:00.000Z`,
			end_time: `${end}T00:00:00.000Z`,
			sources: count ? [{ id: 'example.phone', name: 'Phone', count }] : []
		});

		processNativePayload(state, 'steps', context, {
			timestamp: '2026-03-20T12:00:00.000Z',
			app_version: '1.0.0',
			steps: [
				day('2025-03-20', '2025-03-21', 1_000),
				day('2025-03-21', '2025-03-22', 2_000),
				day('2025-06-01', '2025-06-02'),
				day('2026-03-19', '2026-03-20')
			]
		});

		expect(state.steps.days.map(({ date, count }) => [date, count])).toEqual([
			['2025-03-21', 2_000],
			['2025-06-01', 6_000],
			['2026-03-19', 0]
		]);
	});

	it('preserves older history when a new seven-day payload is processed', () => {
		const state = createDefaultAppState(new Date('2026-03-20T12:00:00.000Z'));
		processNativePayload(
			state,
			'screenTime',
			context,
			screenPayload('2026-03-14', '2026-03-20T12:00:00.000Z')
		);
		processNativePayload(
			state,
			'screenTime',
			context,
			screenPayload('2026-03-21', '2026-03-21T12:00:00.000Z')
		);

		expect(state.screenTime.days.map(({ date }) => date)).toEqual(['2026-03-14', '2026-03-21']);
	});
});

describe('native payload ingestion', () => {
	afterAll(() => localAppStore.deleteDatabase());

	it('raises the data revision only when a sync changes what the app shows', async () => {
		const start = nativeDataRevision();
		const ingest = (timestamp: string, end: string) =>
			ingestNativePayload('sleep', context, sleepPayload(timestamp, end));

		await ingest('2026-03-20T23:50:00.000Z', '2026-03-20T22:35:00.000Z');
		expect(nativeDataRevision()).toBe(start + 1);
		await ingest('2026-03-20T23:55:00.000Z', '2026-03-20T22:35:00.000Z');
		expect(nativeDataRevision()).toBe(start + 1);
		expect((await localAppStore.readDomains(['sleep'])).sleep.lastReceivedAt).toBe(
			'2026-03-20T23:55:00.000Z'
		);
		await ingest('2026-03-20T23:59:00.000Z', '2026-03-20T22:36:00.000Z');
		expect(nativeDataRevision()).toBe(start + 2);
	});

	it('lowers a doubled count on the next sync and keeps its award and older days', async () => {
		const state = createDefaultAppState(new Date('2026-03-01T12:00:00.000Z'));
		state.steps.days = [
			{ date: '2026-03-10', count: 9_000, sources: [] },
			{ date: '2026-03-19', count: 8_000, sources: [] }
		].map((day) => ({ ...day, sourceEndAt: `${day.date}T23:00:00.000Z` }));
		state.steps.days[0].sources = [{ id: 'example.old', name: 'Old', count: 9_000 }];
		state.gamification.awards = [{ trackerId: 'steps', localDate: '2026-03-19', points: 20 }];
		await localAppStore.replaceState(state);
		const revision = nativeDataRevision();
		const payload = (watch: number): StepsPayload => ({
			timestamp: '2026-03-20T12:00:00.000Z',
			app_version: '1.0.0',
			steps: [
				{
					start_time: '2026-03-19T00:00:00.000Z',
					end_time: '2026-03-20T00:00:00.000Z',
					sources: [
						{ id: 'example.phone', name: 'Phone', count: 3_900 },
						{ id: 'example.watch', name: 'Watch', count: watch }
					]
				}
			]
		});

		await ingestNativePayload('steps', context, payload(4_100));
		const { steps, gamification } = await localAppStore.read();

		expect(steps.days.map(({ count }) => count)).toEqual([9_000, 4_100]);
		expect(steps.days[0].sources).toHaveLength(1);
		expect(gamification.awards).toContainEqual({
			trackerId: 'steps',
			localDate: '2026-03-19',
			points: 20
		});
		expect(nativeDataRevision()).toBe(revision + 1);
		await ingestNativePayload('steps', context, payload(4_100));
		expect(nativeDataRevision()).toBe(revision + 1);
		await ingestNativePayload('steps', context, payload(3_000));
		expect(nativeDataRevision()).toBe(revision + 2);
	});

	it('replaces the apps of synced days and keeps untracked apps of older days', async () => {
		const app = (name: string) => ({
			package: name,
			name,
			minutes: 5,
			last_used: '2026-03-14T10:00:00.000Z'
		});
		const state = createDefaultAppState(new Date('2026-03-14T12:00:00.000Z'));
		state.screenTime.trackedPackages = ['tracked.app'];
		state.screenTime.days = ['2026-03-10', '2026-03-14'].map((date) => ({
			date,
			totalMinutes: 10,
			apps: [app('tracked.app'), app('untracked.app')],
			sourceTimestamp: '2026-03-14T10:00:00.000Z'
		}));
		await localAppStore.replaceState(state);

		await ingestNativePayload(
			'screenTime',
			context,
			screenPayload('2026-03-14', '2026-03-14T12:00:00.000Z')
		);

		const { days } = (await localAppStore.readDomains(['screenTime'])).screenTime;
		expect(days.map(({ apps }) => apps.map((item) => item.package))).toEqual([
			['tracked.app', 'untracked.app'],
			[]
		]);
	});
});

function sleepPayload(timestamp: string, selectedEnd: string): SleepPayload {
	return {
		timestamp,
		app_version: '1.0.0',
		source: 'usage_events',
		dates: ['2026-03-20'],
		activity_intervals: [
			{
				package: 'selected.app',
				name: 'Selected',
				start_time: '2026-03-20T22:30:00.000Z',
				end_time: selectedEnd
			},
			{
				package: 'ignored.app',
				name: 'Ignored',
				start_time: '2026-03-20T22:30:00.000Z',
				end_time: '2026-03-20T23:30:00.000Z'
			}
		],
		screen_interactive: []
	};
}

function screenPayload(date: string, timestamp: string) {
	return {
		timestamp,
		app_version: '1.0.0',
		source: 'screen_time' as const,
		screen_time: [{ date, total_screen_time_minutes: 10, apps: [] }]
	};
}
