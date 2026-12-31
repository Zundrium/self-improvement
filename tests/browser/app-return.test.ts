import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRawSnippet, mount, unmount } from 'svelte';

const mocks = vi.hoisted(() => ({
	invalidate: vi.fn(() => Promise.resolve()),
	syncStale: vi.fn(() => Promise.resolve()),
	revision: 0,
	outcome: 'success',
	resume: undefined as (() => void) | undefined
}));

vi.mock('$app/navigation', () => ({
	beforeNavigate: vi.fn(),
	goto: vi.fn(),
	invalidate: mocks.invalidate
}));
vi.mock('$app/state', () => ({
	navigating: {},
	page: { url: new URL('http://localhost/profile'), data: {} }
}));
vi.mock('$lib/api', () => ({
	GAMIFICATION_CHANGED_EVENT: 'gamification:changed',
	apiRequest: vi.fn(),
	localOperation: vi.fn(),
	recordAchievementEvents: vi.fn(),
	resetApplicationCaches: vi.fn(),
	mobileRepository: {
		loadStatus: async () => ({
			version: 2,
			trackers: {
				steps: { permission: 'granted', outcome: mocks.outcome },
				sleep: { permission: 'granted', outcome: 'success' },
				screenTime: { permission: 'granted', outcome: 'success' }
			}
		})
	}
}));
vi.mock('$lib/local/native-processing', () => ({ nativeDataRevision: () => mocks.revision }));
vi.mock('$native/android-data', () => ({
	androidSyncCoordinator: { syncStale: mocks.syncStale },
	enabledNativeTrackerIds: () => []
}));
vi.mock('$native/platform', () => ({
	isNativeAndroid: () => true,
	requireNativeAndroid: () => undefined
}));
vi.mock('$native/back-navigation', () => ({ listenForBack: async () => () => undefined }));
vi.mock('$native/app', () => ({
	listenForResume: async (listener: () => void) => {
		mocks.resume = listener;
		return () => undefined;
	}
}));
vi.mock('$native/google-drive-backup', () => ({ runScheduledGoogleDriveBackup: vi.fn() }));
vi.mock('../../src/routes/sleep/reminders', () => ({ rescheduleBedtimeReminderFromApi: vi.fn() }));

import Layout from '../../src/routes/+layout.svelte';

let layout: ReturnType<typeof mount>;

beforeEach(async () => {
	layout = mount(Layout, {
		target: document.body,
		props: {
			data: { startupError: 'Only the lifecycle is under test.' },
			params: {},
			children: createRawSnippet(() => ({ render: () => '<p></p>' }))
		} as never
	});
	await vi.waitFor(() => expect(mocks.resume).toBeDefined());
	await vi.waitFor(() => expect(mocks.syncStale).toHaveBeenCalledTimes(1));
	await settle();
	mocks.invalidate.mockClear();
	mocks.syncStale.mockClear();
});

afterEach(async () => {
	await unmount(layout);
	mocks.syncStale.mockReset();
	mocks.syncStale.mockResolvedValue(undefined);
	mocks.outcome = 'success';
	mocks.resume = undefined;
});

describe('returning to the app', () => {
	it('refreshes once when the sync changed nothing', async () => {
		returnToApp();
		await settle();

		expect(mocks.syncStale).toHaveBeenCalledTimes(1);
		expect(mocks.invalidate).toHaveBeenCalledTimes(1);
	});

	it('refreshes once more when the sync changed data', async () => {
		mocks.syncStale.mockImplementation(async () => {
			mocks.revision += 1;
		});
		returnToApp();
		await settle();

		expect(mocks.syncStale).toHaveBeenCalledTimes(1);
		expect(mocks.invalidate).toHaveBeenCalledTimes(2);
	});

	it('refreshes once more when a tracker starts failing', async () => {
		mocks.syncStale.mockImplementation(async () => {
			mocks.outcome = 'failed';
		});
		returnToApp();
		await settle();

		expect(mocks.invalidate).toHaveBeenCalledTimes(2);
	});
});

function returnToApp() {
	document.dispatchEvent(new Event('visibilitychange'));
	mocks.resume?.();
}

function settle() {
	return new Promise((resolve) => setTimeout(resolve, 100));
}
