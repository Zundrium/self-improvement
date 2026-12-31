import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultAppState, LocalAppDatabase, LocalAppStore } from '../state';
import { BACKUP_ENVELOPE_VERSION, parseBackupJson, serializeBackupEnvelope } from '../backup';
import { LocalAppService } from '../service';
import type { NativeDatabaseConnection } from './connection';

const files = vi.hoisted(() => ({
	values: new Map<string, string>(),
	failNextRead: false,
	failWriteNumber: undefined as number | undefined,
	readPaths: [] as string[],
	failSecurePath: undefined as string | undefined,
	failStatPath: undefined as string | undefined,
	failDeletePath: undefined as string | undefined,
	reads: 0
}));

vi.mock('@capacitor/filesystem', () => ({
	Directory: { Data: 'DATA' },
	Filesystem: {
		writeFile: async ({ path, data }: { path: string; data: string }) => {
			if (files.failWriteNumber !== undefined && (files.failWriteNumber -= 1) === 0)
				throw new Error('Storage is full');
			files.values.set(path, data);
		},
		readFile: async ({ path }: { path: string }) => {
			files.reads += 1;
			files.readPaths.push(path);
			if (files.failNextRead) {
				files.failNextRead = false;
				throw new Error('Transient I/O failure');
			}
			if (!files.values.has(path)) throw new Error('Missing file');
			return { data: files.values.get(path) };
		},
		stat: async ({ path }: { path: string }) => {
			if (files.failStatPath === path) {
				files.failStatPath = undefined;
				throw nativeFileError('Could not verify original file', 'OS-PLUG-FILE-0013');
			}
			if (!files.values.has(path)) throw nativeFileError('Missing file', 'OS-PLUG-FILE-0008');
			return { type: 'file' };
		},
		rename: async ({ from, to }: { from: string; to: string }) => {
			if (files.failSecurePath === from) {
				files.failSecurePath = undefined;
				throw new Error('Could not secure original file');
			}
			if (!files.values.has(from)) throw new Error('Missing file');
			if (files.values.has(to)) throw new Error('Destination already exists');
			files.values.set(to, files.values.get(from) as string);
			files.values.delete(from);
		},
		deleteFile: async ({ path }: { path: string }) => {
			if (files.failDeletePath === path) {
				files.failDeletePath = undefined;
				throw nativeFileError('Could not delete promoted file', 'OS-PLUG-FILE-0013');
			}
			if (!files.values.has(path)) throw nativeFileError('Missing file', 'OS-PLUG-FILE-0008');
			files.values.delete(path);
		}
	}
}));

afterEach(() => {
	files.values.clear();
	files.failNextRead = false;
	files.failSecurePath = undefined;
	files.failStatPath = undefined;
	files.failDeletePath = undefined;
	files.failWriteNumber = undefined;
	files.readPaths = [];
	files.reads = 0;
});

describe('several photos per meal', () => {
	const image = (value: string) => `data:image/jpeg;base64,${btoa(value)}`;
	const photo = (name: string) => ({
		imageDataUrl: image(name),
		thumbnailDataUrl: image(`small ${name}`)
	});
	const contents = () => [...files.values.values()].map(atob).sort();
	const withThumbnails = (...names: string[]) =>
		names.flatMap((name) => [name, `small ${name}`]).sort();

	async function setup() {
		const sqlite = new DatabaseSync(':memory:');
		const controls: AdapterControls = {};
		const database = new LocalAppDatabase(`media-photos-${crypto.randomUUID()}`);
		const store = new LocalAppStore(database, async () => sqliteAdapter(sqlite, controls));
		const service = new LocalAppService(store, () => new Date('2026-09-05T12:00:00.000Z'));
		await store.replaceState({
			...nutritionState(),
			nutrition: {
				profile: {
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
				},
				entries: [],
				fastingDates: []
			}
		});
		const body = (photos: unknown[]) => ({
			date: '2026-09-05',
			time: '10:00',
			timeZoneOffset: 0,
			meals: [{ id: 'meal', name: 'Lunch', photos, ingredients: [{ name: 'Rice', calories: 1 }] }]
		});
		const { entry } = await service.execute(
			'createNutritionEntry',
			body(['a', 'b', 'c', 'd'].map(photo))
		);
		return {
			store,
			service,
			controls,
			entry,
			photos: entry.meals[0].photos,
			save: (photos: unknown[]) =>
				service.execute('updateNutritionEntry', { entryId: entry.id, entry: body(photos) }),
			storedImages: async () =>
				(await service.execute('nutritionEntry', { entryId: entry.id })).entry.meals[0].photos.map(
					({ imageDataUrl }) => atob(imageDataUrl.split(',')[1])
				),
			close: () => {
				database.close();
				sqlite.close();
			}
		};
	}

	it('round-trips four photos in order through a backup', async () => {
		const { store, photos, storedImages, close } = await setup();
		try {
			const envelope = {
				version: BACKUP_ENVELOPE_VERSION,
				createdAt: '2026-09-05T12:00:00.000Z',
				state: await store.exportState()
			};
			const restored = parseBackupJson(serializeBackupEnvelope(envelope));
			expect(restored.state.nutrition.entries[0].meals[0].photos).toEqual(photos);

			await store.replaceState(createDefaultAppState());
			expect(contents()).toEqual([]);
			await store.replaceState(restored.state);

			expect(await storedImages()).toEqual(['a', 'b', 'c', 'd']);
			expect(contents()).toEqual(withThumbnails('a', 'b', 'c', 'd'));
		} finally {
			close();
		}
	});

	it('adds, removes and reorders photos without touching the files of others', async () => {
		const { photos, save, storedImages, close } = await setup();
		try {
			const [a, b, c, d] = photos;
			const before = new Map(files.values);

			await save([d, b, a, c]);
			expect(await storedImages()).toEqual(['d', 'b', 'a', 'c']);
			expect(files.values).toEqual(before);

			await save([d, a]);
			expect(await storedImages()).toEqual(['d', 'a']);
			expect(contents()).toEqual(withThumbnails('a', 'd'));

			await save([photo('e'), a, d]);
			expect(await storedImages()).toEqual(['e', 'a', 'd']);
			expect(contents()).toEqual(withThumbnails('a', 'd', 'e'));

			await save([]);
			expect(contents()).toEqual([]);
		} finally {
			close();
		}
	});

	it.each([
		['writing the second new file', { failWriteNumber: 2 }, {}],
		['the database commit', {}, { failNextCommit: true }]
	])('keeps every photo and its order when %s fails', async (_step, file, control) => {
		const { photos, save, storedImages, controls, close } = await setup();
		try {
			const [a, b, c, d] = photos;
			const before = new Map(files.values);
			Object.assign(files, file);
			Object.assign(controls, control);

			await expect(
				save([d, photo('e'), a, { ...b, imageDataUrl: image('changed') }])
			).rejects.toThrow();

			expect(files.values).toEqual(before);
			expect(await storedImages()).toEqual(['a', 'b', 'c', 'd']);
			await save([c, d, a, b]);
			expect(await storedImages()).toEqual(['c', 'd', 'a', 'b']);
		} finally {
			close();
		}
	});

	it('reads only the first thumbnail of each entry for the day log', async () => {
		const { store, service, photos, save, close } = await setup();
		try {
			const [a, b] = photos;
			const log = () => service.execute('nutritionLog', { date: '2026-09-05' });
			files.readPaths = [];
			const [entry] = (await log()).entries;
			expect(entry.thumbnail).toBe(image('small a'));
			expect(entry).not.toHaveProperty('meals');
			expect(files.readPaths).toEqual([expect.stringContaining(`${a.id}-thumbnail`)]);

			await save([b, a]);
			expect((await log()).entries[0].thumbnail).toBe(image('small b'));

			await store.replaceState({
				...nutritionState(),
				nutrition: {
					...(await store.read()).nutrition,
					entries: nutritionState().nutrition.entries
				}
			});
			files.readPaths = [];
			expect((await log()).entries[0].thumbnail).toBe(image('hello'));
			expect(files.readPaths).toHaveLength(1);
		} finally {
			close();
		}
	});

	it('exports photos when only a thumbnail cannot be read', async () => {
		const { store, close } = await setup();
		try {
			for (const path of files.values.keys())
				if (path.includes('-thumbnail')) files.values.delete(path);
			const [{ meals }] = (await store.exportState()).nutrition.entries;
			expect(meals[0].photos.map(({ thumbnailDataUrl }) => thumbnailDataUrl)).toEqual(
				Array(4).fill('')
			);
		} finally {
			close();
		}
	});

	it('unlocks the photo achievement for a meal with photos', async () => {
		const { store, close } = await setup();
		try {
			const { achievementUnlocks } = (await store.readDomains(['gamification'])).gamification;
			expect(achievementUnlocks.map(({ achievementId }) => achievementId)).toContain(
				'nutrition-photo-meal'
			);
		} finally {
			close();
		}
	});

	it('finds a photo meal that was stored before the achievement was checked', async () => {
		const { store, entry, close } = await setup();
		try {
			await store.updateDomains(['gamification'], (state) => {
				state.gamification.achievementUnlocks = [];
			});
			const projection = await store.readGamificationProjection();
			expect(projection.nutrition.entries.find(({ id }) => id === entry.id)?.meals).toMatchObject([
				{ photos: [{}, {}, {}, {}] }
			]);
		} finally {
			close();
		}
	});
});

describe('native nutrition media safety', () => {
	it('does not read nutrition files for repeated bootstrap or gamification queries', async () => {
		const sqlite = new DatabaseSync(':memory:');
		const database = new LocalAppDatabase(`media-gamification-${crypto.randomUUID()}`);
		const store = new LocalAppStore(database, async () => sqliteAdapter(sqlite));
		const now = new Date('2026-09-05T12:00:00.000Z');
		const service = new LocalAppService(store, () => now);
		try {
			await store.replaceState(nutritionState());
			files.reads = 0;
			await service.request('/api/app/bootstrap');
			await service.request('/api/app/bootstrap');
			await service.request('/api/app/gamification');
			expect(files.reads).toBe(0);
		} finally {
			database.close();
			sqlite.close();
		}
	});

	it('edits one entry without reading or changing the photos and meals of others', async () => {
		const sqlite = new DatabaseSync(':memory:');
		const database = new LocalAppDatabase(`media-scoped-edit-${crypto.randomUUID()}`);
		const store = new LocalAppStore(database, async () => sqliteAdapter(sqlite));
		const service = new LocalAppService(store, () => new Date('2026-09-05T12:00:00.000Z'));
		try {
			const state = nutritionState();
			const [entry] = state.nutrition.entries;
			const [meal] = entry.meals;
			state.nutrition.entries.push({
				...entry,
				id: 'other',
				meals: [
					{ ...meal, id: 'other-first', photos: [] },
					{ ...meal, id: 'other-second', photos: [{ ...meal.photos[0], id: 'other-photo' }] }
				]
			});
			await store.replaceState(state);
			await service.request('/api/app/bootstrap');
			const others = () =>
				sqlite.prepare("SELECT * FROM nutrition_meals WHERE entry_id = 'other' ORDER BY id").all();
			const before = others();
			files.reads = 0;

			const saved = await service.request('/api/app/nutrition/entry/entry', {
				method: 'PUT',
				body: JSON.stringify({
					date: '2026-09-05',
					time: '10:00',
					timeZoneOffset: 0,
					notes: 'Edited'
				})
			});

			expect(files.reads).toBe(1);
			expect(saved).toMatchObject({
				entry: {
					notes: 'Edited',
					meals: [{ photos: [{ imageDataUrl: 'data:image/jpeg;base64,aGVsbG8=' }] }]
				}
			});
			expect(before).toHaveLength(2);
			expect(others()).toEqual(before);
		} finally {
			database.close();
			sqlite.close();
		}
	});

	it('preserves the original file and row after a transient media read failure during an edit', async () => {
		const sqlite = new DatabaseSync(':memory:');
		const database = new LocalAppDatabase(`media-safety-${crypto.randomUUID()}`);
		const store = new LocalAppStore(database, async () => sqliteAdapter(sqlite));
		try {
			await store.replaceState(nutritionState());
			const original = sqlite
				.prepare('SELECT relative_path, byte_size FROM nutrition_media')
				.get() as { relative_path: string; byte_size: number };

			files.failNextRead = true;
			await store.updateDomains(['nutrition'], (state) => {
				state.nutrition.entries[0].notes = 'Metadata only';
			});

			const retained = sqlite
				.prepare('SELECT relative_path, byte_size FROM nutrition_media')
				.get() as { relative_path: string; byte_size: number };
			expect(retained).toEqual(original);
			expect(files.values.get(original.relative_path)).toBe('aGVsbG8=');
		} finally {
			database.close();
			sqlite.close();
		}
	});

	it('fails an export on a transient media read and succeeds when retried', async () => {
		const sqlite = new DatabaseSync(':memory:');
		const database = new LocalAppDatabase(`media-export-${crypto.randomUUID()}`);
		const store = new LocalAppStore(database, async () => sqliteAdapter(sqlite));
		try {
			await store.replaceState(nutritionState());
			files.failNextRead = true;
			await expect(store.exportState()).rejects.toThrow('Please retry the backup');
			await expect(store.exportState()).resolves.toMatchObject({
				nutrition: {
					entries: [{ meals: [{ photos: [{ imageDataUrl: 'data:image/jpeg;base64,aGVsbG8=' }] }] }]
				}
			});
		} finally {
			database.close();
			sqlite.close();
		}
	});

	it('restores a missing native file even when its media path is unchanged', async () => {
		const sqlite = new DatabaseSync(':memory:');
		const database = new LocalAppDatabase(`media-restore-${crypto.randomUUID()}`);
		const store = new LocalAppStore(database, async () => sqliteAdapter(sqlite));
		try {
			await store.replaceState(nutritionState());
			const backup = await store.exportState();
			const path = String(
				sqlite.prepare('SELECT relative_path FROM nutrition_media').get()?.relative_path
			);
			files.values.delete(path);

			await store.replaceState(backup);

			expect(files.values.get(path)).toBe('aGVsbG8=');
			expect(
				(await store.readNutritionEntry('entry')).nutrition.entries[0].meals[0].photos[0]
					.imageDataUrl
			).toBe('data:image/jpeg;base64,aGVsbG8=');
		} finally {
			database.close();
			sqlite.close();
		}
	});

	it('removes staged files when starting the database transaction fails', async () => {
		const sqlite = new DatabaseSync(':memory:');
		const controls: AdapterControls = {};
		const database = new LocalAppDatabase(`media-begin-failure-${crypto.randomUUID()}`);
		const store = new LocalAppStore(database, async () => sqliteAdapter(sqlite, controls));
		try {
			await store.replaceState(nutritionState());
			const backup = await store.exportState();
			const path = mediaPath(sqlite);
			controls.failNextBegin = true;

			await expect(store.replaceState(backup)).rejects.toThrow('Could not begin transaction');

			expect(files.values.get(path)).toBe('aGVsbG8=');
			expect(stagingPaths()).toEqual([]);
		} finally {
			database.close();
			sqlite.close();
		}
	});

	it('uses unique staging names and ignores stale fixed-name artifacts', async () => {
		const sqlite = new DatabaseSync(':memory:');
		const database = new LocalAppDatabase(`media-unique-stage-${crypto.randomUUID()}`);
		const store = new LocalAppStore(database, async () => sqliteAdapter(sqlite));
		try {
			await store.replaceState(nutritionState());
			const backup = await store.exportState();
			const path = mediaPath(sqlite);
			files.values.set(`${path}.tmp`, 'stale-temp');
			files.values.set(`${path}.bak`, 'stale-backup');

			await store.replaceState(backup);

			expect(files.values.get(path)).toBe('aGVsbG8=');
			expect(files.values.get(`${path}.tmp`)).toBe('stale-temp');
			expect(files.values.get(`${path}.bak`)).toBe('stale-backup');
			expect(stagingPaths()).toEqual([]);
		} finally {
			database.close();
			sqlite.close();
		}
	});

	it('aborts replacement when the existing file cannot be secured', async () => {
		const sqlite = new DatabaseSync(':memory:');
		const database = new LocalAppDatabase(`media-secure-failure-${crypto.randomUUID()}`);
		const store = new LocalAppStore(database, async () => sqliteAdapter(sqlite));
		try {
			await store.replaceState(nutritionState());
			const backup = await store.exportState();
			const path = mediaPath(sqlite);
			files.values.set(path, 'corrupt-original');
			files.failSecurePath = path;

			await expect(store.replaceState(backup)).rejects.toThrow('Could not secure original file');

			expect(files.values.get(path)).toBe('corrupt-original');
			expect(stagingPaths()).toEqual([]);
		} finally {
			database.close();
			sqlite.close();
		}
	});

	it('preserves the original when checking a failed secure operation also fails', async () => {
		const sqlite = new DatabaseSync(':memory:');
		const database = new LocalAppDatabase(`media-stat-failure-${crypto.randomUUID()}`);
		const store = new LocalAppStore(database, async () => sqliteAdapter(sqlite));
		try {
			await store.replaceState(nutritionState());
			const backup = await store.exportState();
			const path = mediaPath(sqlite);
			files.values.set(path, 'original');
			files.failSecurePath = path;
			files.failStatPath = path;

			await expect(store.replaceState(backup)).rejects.toThrow('Could not verify original file');

			expect(files.values.get(path)).toBe('original');
			expect(stagingPaths()).toEqual([]);
		} finally {
			database.close();
			sqlite.close();
		}
	});

	it('restores the original file when the database commit fails after promotion', async () => {
		const sqlite = new DatabaseSync(':memory:');
		const controls: AdapterControls = {};
		const database = new LocalAppDatabase(`media-commit-failure-${crypto.randomUUID()}`);
		const store = new LocalAppStore(database, async () => sqliteAdapter(sqlite, controls));
		try {
			await store.replaceState(nutritionState());
			const backup = await store.exportState();
			const path = mediaPath(sqlite);
			files.values.set(path, 'corrupt-original');
			controls.failNextCommit = true;

			await expect(store.replaceState(backup)).rejects.toThrow('Could not commit transaction');

			expect(files.values.get(path)).toBe('corrupt-original');
			expect(stagingPaths()).toEqual([]);
		} finally {
			database.close();
			sqlite.close();
		}
	});

	it('retains the secured backup when rollback cannot remove the promoted file', async () => {
		const sqlite = new DatabaseSync(':memory:');
		const controls: AdapterControls = {};
		const database = new LocalAppDatabase(`media-rollback-delete-${crypto.randomUUID()}`);
		const store = new LocalAppStore(database, async () => sqliteAdapter(sqlite, controls));
		try {
			await store.replaceState(nutritionState());
			const backup = await store.exportState();
			const path = mediaPath(sqlite);
			files.values.set(path, 'original');
			controls.failNextCommit = true;
			files.failDeletePath = path;

			await expect(store.replaceState(backup)).rejects.toThrow('Could not delete promoted file');

			expect(files.values.get(path)).toBe('aGVsbG8=');
			expect(
				[...files.values.entries()].some(
					([candidate, value]) => candidate.includes('.bak-') && value === 'original'
				)
			).toBe(true);
		} finally {
			database.close();
			sqlite.close();
		}
	});
});

function nativeFileError(message: string, code: string) {
	return Object.assign(new Error(message), { code });
}

function mediaPath(sqlite: DatabaseSync) {
	return String(sqlite.prepare('SELECT relative_path FROM nutrition_media').get()?.relative_path);
}

function stagingPaths() {
	return [...files.values.keys()].filter((path) => /\.(?:tmp|bak)-/.test(path));
}

function nutritionState() {
	const state = createDefaultAppState(new Date('2026-09-05T12:00:00.000Z'));
	const totals = { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, count: 0 };
	state.nutrition.entries.push({
		id: 'entry',
		date: '2026-09-05',
		name: 'Meal',
		notes: '',
		createdAt: state.updatedAt,
		thumbnail: '',
		totals,
		meals: [
			{
				id: 'meal',
				name: 'Meal',
				photos: [
					{ id: 'photo', imageDataUrl: 'data:image/jpeg;base64,aGVsbG8=', thumbnailDataUrl: '' }
				],
				ingredients: [],
				totals
			}
		]
	});
	return state;
}

type AdapterControls = { failNextBegin?: boolean; failNextCommit?: boolean };

function sqliteAdapter(
	sqlite: DatabaseSync,
	controls: AdapterControls = {}
): NativeDatabaseConnection {
	return {
		beginTransaction: async () => {
			if (controls.failNextBegin) {
				controls.failNextBegin = false;
				throw new Error('Could not begin transaction');
			}
			sqlite.exec('BEGIN;');
		},
		commitTransaction: async () => {
			if (controls.failNextCommit) {
				controls.failNextCommit = false;
				throw new Error('Could not commit transaction');
			}
			sqlite.exec('COMMIT;');
		},
		rollbackTransaction: async () => sqlite.exec('ROLLBACK;'),
		execute: async (sql) => sqlite.exec(sql),
		query: async (sql, values = []) => ({
			values: sqlite.prepare(sql).all(...(values as SQLInputValue[])) as Array<
				Record<string, unknown>
			>
		}),
		run: async (sql, values = []) => sqlite.prepare(sql).run(...(values as SQLInputValue[])),
		delete: async () => undefined
	};
}
