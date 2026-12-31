import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { LocalAppService } from '../service';
import { LocalAppDatabase, LocalAppStore, type NativeAppStateConnection } from '../state';
import { readFileSync } from 'node:fs';
import { SQLITE_SCHEMA_VERSION } from './schema';

const databases: LocalAppDatabase[] = [];

describe('native SQLite integration', () => {
	afterEach(() => {
		for (const database of databases) database.close();
		databases.length = 0;
	});

	it('initializes and reads the default relational state', async () => {
		const sqlite = new DatabaseSync(':memory:');
		const database = new LocalAppDatabase(`native-integration-${crypto.randomUUID()}`);
		databases.push(database);
		const store = new LocalAppStore(database, async () => nativeConnection(sqlite));

		const state = await store.read();
		const bootstrap = await new LocalAppService(store).request<{ profile: { name: string } }>(
			'/api/app/bootstrap'
		);

		expect(state.user.name).toBe('You');
		expect(bootstrap.profile.name).toBe('You');
		expect(sqlite.prepare('PRAGMA user_version;').get()).toEqual({
			user_version: SQLITE_SCHEMA_VERSION
		});
		sqlite.close();
	});

	it('migrates v2 databases and enables Chores without losing profile data', async () => {
		const sqlite = new DatabaseSync(':memory:');
		sqlite.exec(readFileSync(new URL('./fixtures/sqlite-v2.sql', import.meta.url), 'utf8'));
		sqlite.exec(`
			INSERT INTO profile (id, name, created_at)
			VALUES (1, 'Existing user', '2026-03-20T12:00:00.000Z');
			INSERT INTO enabled_trackers (tracker_id, position) VALUES ('steps', 0);
			INSERT INTO step_days (local_date, count, source_end_at)
			VALUES ('2026-03-19', 9000, '2026-03-19T23:00:00.000Z');
		`);
		const database = new LocalAppDatabase(`native-migration-${crypto.randomUUID()}`);
		databases.push(database);
		const store = new LocalAppStore(database, async () => nativeConnection(sqlite));

		const state = await store.readDomains(['profile', 'chores', 'steps']);

		expect(state.user.name).toBe('Existing user');
		expect(state.enabledTrackerIds).toEqual(['steps', 'chores']);
		expect(state.chores.sessions).toEqual([]);
		expect(sqlite.prepare('PRAGMA user_version;').get()).toEqual({
			user_version: SQLITE_SCHEMA_VERSION
		});
		expect(state.steps.days).toMatchObject([{ date: '2026-03-19', count: 9_000, sources: [] }]);
		sqlite.close();
	});

	it('migrates v3 databases to step sources without losing data', async () => {
		const sqlite = new DatabaseSync(':memory:');
		sqlite.exec(readFileSync(new URL('./fixtures/sqlite-v3.sql', import.meta.url), 'utf8'));
		sqlite.exec(`
			INSERT INTO profile (id, name, created_at)
			VALUES (1, 'Existing user', '2026-03-20T12:00:00.000Z');
			INSERT INTO steps_settings (id, daily_goal) VALUES (1, 7000);
			INSERT INTO step_days (local_date, count, source_end_at)
			VALUES ('2026-03-19', 9000, '2026-03-19T23:00:00.000Z');
			INSERT INTO chores_sessions (local_date, duration_seconds, started_at)
			VALUES ('2026-03-19', 600, 1);
		`);
		const database = new LocalAppDatabase(`native-migration-${crypto.randomUUID()}`);
		databases.push(database);
		const store = new LocalAppStore(database, async () => nativeConnection(sqlite));
		const sources = [{ id: 'example.phone', name: 'Phone', count: 4_000 }];

		const state = await store.read();
		await store.updateDomains(['steps'], ({ steps }) => {
			steps.sourceId = 'example.phone';
			steps.days[0].sources = sources;
		});

		expect(state.user.name).toBe('Existing user');
		expect(state.chores.sessions).toHaveLength(1);
		expect(state.steps).toMatchObject({ dailyGoal: 7_000, sourceId: null });
		expect(state.steps.days).toMatchObject([{ date: '2026-03-19', count: 9_000, sources: [] }]);
		expect((await store.readDomains(['steps'])).steps).toMatchObject({
			sourceId: 'example.phone',
			days: [{ count: 9_000, sources }]
		});
		expect(sqlite.prepare('PRAGMA user_version;').get()).toEqual({
			user_version: SQLITE_SCHEMA_VERSION
		});
		sqlite.close();
	});
});

function nativeConnection(database: DatabaseSync): NativeAppStateConnection {
	return {
		beginTransaction: async () => database.exec('BEGIN;'),
		commitTransaction: async () => database.exec('COMMIT;'),
		rollbackTransaction: async () => database.exec('ROLLBACK;'),
		execute: async (statements) => database.exec(statements),
		query: async (statement, values = []) => ({
			values: database.prepare(statement).all(...sqliteValues(values)) as Array<
				Record<string, unknown>
			>
		}),
		run: async (statement, values = []) => database.prepare(statement).run(...sqliteValues(values)),
		delete: async () => undefined
	};
}

function sqliteValues(values: unknown[]) {
	return values as SQLInputValue[];
}
