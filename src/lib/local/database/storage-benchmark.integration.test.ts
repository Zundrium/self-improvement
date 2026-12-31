import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { StepsPayload } from '$domain/payloads';
import type { NutritionLogData } from '$lib/app/model';
import { dateKeysEndingAt } from '$lib/trackers/dates';
import { ingestNativePayload } from '../native-processing';
import { LocalAppService } from '../service';
import { createDefaultAppState, type LocalAppState, localAppStore } from '../state';
import type { NativeDatabaseConnection } from './connection';

type Counts = { rows: number; statements: number; photos: number };

const native = vi.hoisted(() => ({
	files: new Map<string, string>(),
	counts: { rows: 0, statements: 0, photos: 0 },
	open: undefined as (() => unknown) | undefined
}));

vi.mock('@capacitor/core', async (importOriginal) => {
	const original = await importOriginal<typeof import('@capacitor/core')>();
	return {
		...original,
		Capacitor: {
			...original.Capacitor,
			isNativePlatform: () => true,
			getPlatform: () => 'android'
		}
	};
});
vi.mock('$native/database', () => ({
	openNativeSQLiteDatabase: async () => ({
		sqlite: { closeConnection: async () => undefined },
		connection: native.open?.()
	})
}));
vi.mock('@capacitor/filesystem', () => ({
	Directory: { Data: 'DATA' },
	Filesystem: {
		writeFile: async ({ path, data }: { path: string; data: string }) => {
			native.files.set(path, data);
		},
		readFile: async ({ path }: { path: string }) => {
			native.counts.photos += 1;
			if (!native.files.has(path)) throw new Error('Missing file');
			return { data: native.files.get(path) };
		},
		rename: async ({ from, to }: { from: string; to: string }) => {
			native.files.set(to, native.files.get(from) as string);
			native.files.delete(from);
		},
		deleteFile: async ({ path }: { path: string }) => {
			native.files.delete(path);
		}
	}
}));

const NOW = new Date('2026-06-30T12:00:00.000Z');
const TODAY = '2026-06-30';
const DAYS = 365;
const PHOTOS = 60;
const PHOTO_BYTES = 110_000;
const RUNS = 9;
const THUMBNAIL = 'data:image/jpeg;base64,dGh1bWI=';

/** Counts of this benchmark on the code before the storage optimisation (d191577). */
const BEFORE = {
	stepsSync: { rows: 10_590, statements: 48, photos: 0 },
	createMeal: { rows: 21_235, statements: 4_433, photos: 60 }
};

describe('native storage benchmark with one year of data', () => {
	const sqlite = new DatabaseSync(':memory:');
	const service = new LocalAppService();
	const report: Record<string, Counts & { medianMs: number }> = {};

	beforeAll(async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: NOW });
		native.open = () => countingConnection(sqlite);
		await localAppStore.replaceState(yearOfData());
		await service.request('/api/app/bootstrap');
	}, 60_000);

	afterAll(() => {
		vi.useRealTimers();
		sqlite.close();
		console.table(report);
	});

	it('reads the home feed', async () => {
		const feed = await measure('daily read', () => service.request('/api/app/action-feed'));

		expect(feed).toMatchObject({ date: TODAY, daySummary: { steps: 7_000 } });
		expect(report['daily read'].photos).toBe(0);
	});

	it('reads a nutrition day with one thumbnail per entry', async () => {
		const day = await measure('nutrition day read', () =>
			service.request<NutritionLogData>(`/api/app/nutrition/log/${TODAY}`)
		);

		expect(day.entries.map(({ thumbnail }) => thumbnail)).toEqual(Array(3).fill(THUMBNAIL));
		expect(report['nutrition day read'].photos).toBe(3);
	});

	it('syncs steps with at most half of the original reads', async () => {
		await measure('steps sync', (run) =>
			ingestNativePayload('steps', { timeZone: 'UTC' }, stepsPayload(run))
		);

		expect((await localAppStore.readDomains(['steps'])).steps.days.at(-1)?.count).toBe(
			9_000 + RUNS - 1
		);
		expect(reads(report['steps sync'])).toBeLessThanOrEqual(reads(BEFORE.stepsSync) / 2);
	}, 60_000);

	it('creates a meal with at most half of the original reads', async () => {
		await measure('create meal', (run) =>
			service.request('/api/app/nutrition/entries', {
				method: 'POST',
				body: JSON.stringify(newMeal(run))
			})
		);

		const { nutrition } = await localAppStore.readDomains(['nutrition']);
		expect(nutrition.entries).toHaveLength(DAYS * 3 + RUNS);
		expect(
			nutrition.entries
				.flatMap(({ meals }) => meals.flatMap(({ photos }) => photos))
				.filter(({ imageDataUrl }) => imageDataUrl.startsWith('data:'))
		).toHaveLength(PHOTOS + RUNS);
		expect(report['create meal'].photos).toBe(0);
		expect(reads(report['create meal'])).toBeLessThanOrEqual(reads(BEFORE.createMeal) / 2);
	}, 60_000);

	async function measure<T>(name: string, operation: (run: number) => Promise<T>) {
		const durations: number[] = [];
		let first: Counts | undefined;
		let result!: T;
		for (let run = 0; run < RUNS; run += 1) {
			Object.assign(native.counts, { rows: 0, statements: 0, photos: 0 });
			const startedAt = performance.now();
			result = await operation(run);
			durations.push(performance.now() - startedAt);
			first ??= { ...native.counts };
		}
		const median = durations.toSorted((left, right) => left - right)[Math.floor(RUNS / 2)];
		report[name] = { ...(first as Counts), medianMs: Math.round(median * 10) / 10 };
		return result;
	}
});

function reads({ rows, photos }: Counts) {
	return rows + photos;
}

function countingConnection(database: DatabaseSync): NativeDatabaseConnection {
	return {
		beginTransaction: async () => database.exec('BEGIN;'),
		commitTransaction: async () => database.exec('COMMIT;'),
		rollbackTransaction: async () => database.exec('ROLLBACK;'),
		execute: async (statements) => database.exec(statements),
		query: async (statement, values = []) => {
			const rows = database.prepare(statement).all(...(values as SQLInputValue[]));
			native.counts.statements += 1;
			native.counts.rows += rows.length;
			return { values: rows as Array<Record<string, unknown>> };
		},
		run: async (statement, values = []) => {
			native.counts.statements += 1;
			return database.prepare(statement).run(...(values as SQLInputValue[]));
		},
		delete: async () => undefined
	};
}

function yearOfData() {
	const dates = dateKeysEndingAt(TODAY, DAYS);
	const state = createDefaultAppState(new Date(`${dates[0]}T08:00:00.000Z`));
	state.gamification.startedLocalDate = dates[0];
	state.steps.lastReceivedAt = NOW.toISOString();
	state.steps.days = dates.map((date, index) => ({
		date,
		count: date === TODAY ? 7_000 : 3_000 + ((index * 137) % 9_000),
		sourceEndAt: `${date}T11:00:00.000Z`,
		sources: stepSources(date === TODAY ? 7_000 : 3_000 + ((index * 137) % 9_000))
	}));
	state.sleep.days = dates.map((date, index) => sleepDay(date, index));
	state.screenTime.trackedPackages = ['example.app0', 'example.app1', 'example.app2'];
	state.screenTime.days = dates.map((date, index) => ({
		date,
		totalMinutes: 180,
		apps: Array.from({ length: 12 }, (_, app) => ({
			package: `example.app${app}`,
			name: `App ${app}`,
			minutes: 15 + ((index + app) % 90),
			last_used: `${date}T20:00:00.000Z`
		})),
		sourceTimestamp: `${date}T23:00:00.000Z`
	}));
	state.nutrition.profile = {
		weightKg: 70,
		heightCm: 175,
		age: 30,
		gender: 'female',
		activityLevel: 'moderate',
		dailyCalorieGoal: 2_000,
		goalMode: 'custom',
		eatingWindowEnabled: false,
		eatingWindowStart: '12:00',
		eatingWindowEnd: '20:00'
	};
	state.nutrition.entries = dates.flatMap((date, day) =>
		[8, 13, 19].map((hour, slot) => {
			const index = day * 3 + slot;
			return nutritionEntry(date, hour, index, index >= DAYS * 3 - PHOTOS);
		})
	);
	return state;
}

function sleepDay(date: string, index: number): LocalAppState['sleep']['days'][number] {
	const usedApps = Array.from({ length: 4 }, (_, app) => ({
		package: `example.app${app}`,
		name: `App ${app}`,
		seconds: 30 + app
	}));
	return {
		localDate: date,
		configuredBedtime: '22:30',
		windowStartAt: `${date}T22:30:00.000Z`,
		windowEndAt: `${date}T23:59:00.000Z`,
		lateUsageSeconds: 93,
		latestScreenActivityAt: null,
		usedApps,
		violatingApps: usedApps.slice(0, 3),
		status: index % 4 ? 'pass' : 'fail',
		sourceTimestamp: `${date}T23:59:00.000Z`
	};
}

function nutritionEntry(date: string, hour: number, index: number, hasPhoto: boolean) {
	const totals = { calories: 400, proteinG: 20, carbsG: 40, fatG: 12, count: 4 };
	return {
		id: `entry-${index}`,
		date,
		name: 'Example meal',
		notes: '',
		createdAt: `${date}T${String(hour).padStart(2, '0')}:00:00.000Z`,
		thumbnail: '',
		totals,
		meals: [
			{
				id: `meal-${index}`,
				name: 'Example meal',
				photos: hasPhoto
					? [{ id: `photo-${index}`, imageDataUrl: photo(index), thumbnailDataUrl: THUMBNAIL }]
					: [],
				totals,
				ingredients: Array.from({ length: 4 }, (_, position) => ({
					id: `ingredient-${index}-${position}`,
					...ingredient(position)
				}))
			}
		]
	};
}

function ingredient(position: number) {
	return {
		name: `Ingredient ${position}`,
		quantity: 100,
		unit: 'g',
		calories: 100,
		proteinG: 5,
		carbsG: 10,
		fatG: 3,
		notes: ''
	};
}

/** Pseudo-random bytes behave like a compressed photo without containing one. */
function photo(seed: number) {
	const bytes = Buffer.alloc(PHOTO_BYTES);
	let value = seed + 1;
	for (let index = 0; index < bytes.length; index += 1) {
		value = (Math.imul(value, 1_103_515_245) + 12_345) >>> 0;
		bytes[index] = value >>> 16;
	}
	return `data:image/jpeg;base64,${bytes.toString('base64')}`;
}

function stepsPayload(run: number): StepsPayload {
	return {
		timestamp: NOW.toISOString(),
		app_version: '1.0.0',
		steps: dateKeysEndingAt(TODAY, 7).map((date) => ({
			start_time: `${date}T00:00:00.000Z`,
			end_time: date === TODAY ? NOW.toISOString() : `${date}T23:59:59.000Z`,
			sources: stepSources(9_000 + run)
		}))
	};
}

function stepSources(count: number) {
	return [
		{ id: 'example.phone', name: 'Example Phone', count },
		{ id: 'example.watch', name: 'Example Watch', count: count - 500 }
	];
}

function newMeal(run: number) {
	return {
		date: TODAY,
		time: '11:30',
		timeZoneOffset: 0,
		name: 'New meal',
		notes: '',
		meals: [
			{
				name: 'New meal',
				photos: [{ imageDataUrl: photo(10_000 + run), thumbnailDataUrl: THUMBNAIL }],
				ingredients: [0, 1, 2, 3].map(ingredient)
			}
		]
	};
}
