import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { mount, unmount } from 'svelte';
import '../../src/routes/global.css';

const mocks = vi.hoisted(() => ({ steps: 1_000 }));

vi.mock('$app/state', () => ({
	navigating: {},
	page: { url: new URL('http://localhost/profile'), data: {} }
}));
vi.mock('$lib/api', () => ({
	apiRequest: async () => ({
		date: '2026-03-20',
		today: '2026-03-20',
		steps: mocks.steps,
		stepGoal: 5_000,
		sleepStatus: 'pending',
		sleepBedtime: '22:30',
		calories: 0,
		calorieGoal: null,
		happinessRating: null,
		periodFlow: null,
		fitnessWorkoutTitle: 'Rest day'
	})
}));

import AppNavbar from '$lib/components/app/AppNavbar.svelte';
import { appTrackers } from '$lib/trackers/registry';

it('shows the synced step count when the drawer is opened again', async () => {
	const navbar = mount(AppNavbar, {
		target: document.body,
		props: {
			profile: {},
			gamification: {},
			trackers: appTrackers.filter(({ id }) => id === 'steps')
		} as never
	});
	try {
		await page.getByRole('button', { name: 'Open app drawer' }).click();
		await expect.element(page.getByText(`${(1_000).toLocaleString()} steps`)).toBeVisible();
		await page.getByRole('button', { name: 'Close app drawer' }).click();
		mocks.steps = 4_000;
		await page.getByRole('button', { name: 'Open app drawer' }).click();
		await expect.element(page.getByText(`${(4_000).toLocaleString()} steps`)).toBeVisible();
	} finally {
		await unmount(navbar);
	}
});
