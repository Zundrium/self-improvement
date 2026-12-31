import type {} from '@vitest/browser-playwright';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cdp, page, userEvent } from 'vitest/browser';
import { mount, unmount } from 'svelte';
import type { NutritionEntry, NutritionMeal, NutritionPhoto } from '$lib/api-types';
import { dismissTopOverlay } from '$native/back-navigation';
import MealViewHarness from './MealViewHarness.svelte';
import '../../src/routes/global.css';

type AfterNavigate = (navigation: { from: { route: { id: string } } | null }) => void;

const mocks = vi.hoisted(() => ({
	leave: undefined as ((navigation: { cancel: () => void }) => void) | undefined,
	arrive: undefined as AfterNavigate | undefined,
	localOperation: vi.fn<(operation: string, input: unknown) => Promise<unknown>>(),
	goto: vi.fn(() => Promise.resolve())
}));

vi.mock('$lib/api', () => ({ localOperation: mocks.localOperation }));
vi.mock('$lib/local/secrets', () => ({
	localSecretStore: { openRouterApiKey: () => Promise.resolve('test-key') }
}));
vi.mock('$app/navigation', () => ({
	beforeNavigate: (callback: typeof mocks.leave) => (mocks.leave = callback),
	afterNavigate: (callback: AfterNavigate) => (mocks.arrive = callback),
	goto: mocks.goto
}));

const totals = { calories: 300, proteinG: 5, carbsG: 55, fatG: 6, count: 1 };
const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
let component: ReturnType<typeof mount> | undefined;

beforeEach(async () => {
	await page.viewport(390, 844);
	mocks.localOperation.mockReset().mockResolvedValue({});
	mocks.goto.mockReset().mockResolvedValue(undefined);
	fetchMock.mockReset();
	vi.stubGlobal('fetch', fetchMock);
});

afterEach(async () => {
	if (component) await unmount(component);
	component = undefined;
	document.body.innerHTML = '';
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('meal in the log', () => {
	it('opens the view from anywhere on the entry', async () => {
		show('log', entry([meal('Lunch')]));
		const row = page.getByRole('link', { name: /Lunch/ });
		await expect.element(row).toHaveAttribute('href', '/nutrition/entry/entry');
		expect(row.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(64);
		expect(document.querySelectorAll('input, textarea')).toHaveLength(0);
	});

	it('shows a placeholder for a thumbnail that cannot be read', async () => {
		show('log', { ...entry([meal('Lunch')]), thumbnail: 'stored-media:photo' });
		await expect.element(page.getByRole('link', { name: /Lunch/ })).toBeVisible();
		expect(document.querySelector('img')).toBeNull();
	});
});

describe('meal view', () => {
	it('shows the whole photo and the meal without a form', async () => {
		show('view', { ...entry([meal('Lunch', [photo('tall', 300, 900)])]), notes: 'With butter' });
		await expect.element(page.getByRole('heading', { name: 'Lunch' })).toBeVisible();
		await expect.element(page.getByText('Saturday, September 5, 12:30 PM')).toBeVisible();
		await expect.element(page.getByLabelText('Meal totals')).toHaveTextContent('300 kcal');
		await expect.element(page.getByText('200 g')).toBeVisible();
		await expect.element(page.getByText('With butter')).toBeVisible();
		expect(getComputedStyle(image('Meal photo 1')).objectFit).toBe('contain');
		expect(document.querySelectorAll('input, textarea')).toHaveLength(0);
		await expect
			.element(page.getByRole('link', { name: 'Edit' }))
			.toHaveAttribute('href', '/nutrition/entry/entry/edit');
		await expect
			.element(page.getByRole('link', { name: 'Back to food log' }))
			.toHaveAttribute('href', '/nutrition/log/2026-09-05');
	});

	it('has no photo area without photos', async () => {
		show('view', entry([meal('Lunch')]));
		await expect.element(page.getByRole('heading', { name: 'Lunch' })).toBeVisible();
		expect(document.querySelector('[aria-label="Photos"]')).toBeNull();
	});

	it('moves through several photos and marks the one that is shown', async () => {
		show('view', entry([meal('Lunch', threePhotos())]));
		const second = page.getByRole('button', { name: 'Show photo 2' });
		await expect.element(second).toHaveAttribute('aria-current', 'false');
		await second.click();
		await expect.element(second).toHaveAttribute('aria-current', 'true');
		await expect.element(page.getByRole('button', { name: 'Open photo 2 of 3' })).toBeInViewport();
	});

	it('shows both meals of an older entry with their own photos', async () => {
		show('view', entry([meal('Soup', [photo('a')]), meal('Bread', [photo('b')])]));
		await expect.element(page.getByRole('region', { name: 'Soup' })).toBeVisible();
		await expect
			.element(page.getByRole('region', { name: 'Bread' }).getByRole('img'))
			.toHaveAttribute('src', photo('b').imageDataUrl);
		await expect.element(page.getByLabelText('Meal totals')).toHaveTextContent('600 kcal');
	});
});

describe('full-screen photos', () => {
	it('shows the whole photo, moves with buttons and keys, and returns focus', async () => {
		await openPhoto(1);
		await expect.element(position()).toHaveTextContent('1 of 3');
		await expectWhole(1);
		await viewer().getByRole('button', { name: 'Next photo' }).click();
		await expect.element(position()).toHaveTextContent('2 of 3');
		await userEvent.keyboard('{ArrowRight}{ArrowRight}');
		await expect.element(position()).toHaveTextContent('3 of 3');
		await expectWhole(3);
		await userEvent.keyboard('{ArrowLeft}');
		await expect.element(position()).toHaveTextContent('2 of 3');
		expect(getComputedStyle(document.body).overflow).toBe('hidden');

		await userEvent.keyboard('{Escape}');
		await expect.element(viewer()).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Open photo 1 of 3' })).toHaveFocus();
	});

	it.each([
		['the close button', () => viewer().getByRole('button', { name: 'Close photo' }).click()],
		['Android Back', () => Promise.resolve(expect(dismissTopOverlay()).toBe(true))]
	])('closes with %s', async (_way, close) => {
		await openPhoto(1);
		await close();
		await expect.element(viewer()).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Open photo 1 of 3' })).toHaveFocus();
		expect(dismissTopOverlay()).toBe(false);
	});

	it('swipes between photos and stays within them', async () => {
		await openPhoto(1);
		await touch([[300, 400]], [[100, 410]]);
		await expect.element(position()).toHaveTextContent('2 of 3');
		await touch([[100, 400]], [[300, 410]]);
		await touch([[100, 400]], [[300, 410]]);
		await expect.element(position()).toHaveTextContent('1 of 3');
		await touch([[200, 400]], [[205, 600]]);
		await expect.element(position()).toHaveTextContent('1 of 3');
		await expectWhole(1);
	});

	it('pinches to zoom, then drags the photo instead of changing it', async () => {
		await openPhoto(1);
		await touch(
			[
				[170, 420],
				[220, 420]
			],
			[
				[95, 420],
				[295, 420]
			]
		);
		await expect.poll(() => zoom(1).scale).toBeGreaterThan(3);
		const before = zoom(1).x;
		await touch([[250, 420]], [[150, 420]]);
		await expect.poll(() => zoom(1).x).toBeLessThan(before - 50);
		await expect.element(position()).toHaveTextContent('1 of 3');
		await touch([[380, 420]], [[10, 420]]);
		await touch([[380, 420]], [[10, 420]]);
		const { x, scale } = zoom(1);
		expect(x).toBeCloseTo((-390 * (scale - 1)) / 2, 0);
	});

	it('double taps to zoom in and out, and starts the next photo whole', async () => {
		await openPhoto(1);
		await doubleTap();
		await expect.poll(() => zoom(1).scale).toBe(2.5);
		await doubleTap();
		await expect.poll(() => zoom(1).scale).toBe(1);
		await doubleTap();
		await userEvent.keyboard('{ArrowRight}{ArrowLeft}');
		await expect.poll(() => zoom(1).scale).toBe(1);
	});

	it('skips nothing when a photo cannot be read', async () => {
		show('view', entry([meal('Lunch', [photo('a'), unreadable()])]));
		await page.getByRole('button', { name: 'Open photo 1 of 2' }).click();
		await userEvent.keyboard('{ArrowRight}');
		await expect.element(viewer().getByText('Photo can’t be shown')).toBeInViewport();
	});
});

describe('meal edit', () => {
	it('adds and removes a photo without losing the others', async () => {
		const [first, second] = threePhotos();
		show('edit', entry([meal('Lunch', [first, second, unreadable()])]));
		await expect.element(save()).toBeDisabled();
		await page.getByRole('button', { name: 'Remove photo 1' }).click();
		await chooseFile();
		await expect.element(page.getByRole('img', { name: 'Meal photo 3' })).toBeVisible();
		await save().click();

		const { photos } = saved().meals[0];
		expect(photos.slice(0, 2)).toEqual([second, unreadable()]);
		expect(photos).toHaveLength(3);
		expect(photos[2].imageDataUrl).toMatch(/^data:image\/jpeg/);
	});

	it('returns to the view it came from after saving', async () => {
		const back = vi.spyOn(history, 'back').mockImplementation(() => {});
		show('edit', entry([meal('Lunch')]));
		mocks.arrive?.({ from: { route: { id: '/nutrition/entry/[entryId]' } } });
		await page.getByLabelText('Meal name').fill('Late lunch');
		await save().click();
		await expect.poll(() => back.mock.calls.length).toBe(1);
		expect(saved()).toMatchObject({ name: 'Late lunch', date: '2026-09-05', time: '12:30' });
	});

	it('opens the view when it was not opened from there, and keeps a failed save', async () => {
		show('edit', entry([meal('Lunch')]));
		await page.getByLabelText('Notes', { exact: true }).fill('Half the pack');
		mocks.localOperation.mockRejectedValueOnce(new Error('Storage is full.'));
		await save().click();
		await expect.element(page.getByRole('alert')).toHaveTextContent('Storage is full.');
		await expect
			.element(page.getByLabelText('Notes', { exact: true }))
			.toHaveValue('Half the pack');
		await save().click();
		await expect
			.poll(() => mocks.goto.mock.calls[0])
			.toEqual(['/nutrition/entry/entry', { replaceState: true }]);
	});

	it('keeps both meals of an older entry with their own photos', async () => {
		const meals = [meal('Soup', [photo('a')]), meal('Bread', [unreadable()])];
		show('edit', entry(meals));
		await page.getByRole('region', { name: 'Meal 2' }).getByLabelText('Meal name').fill('Toast');
		await save().click();
		expect(saved().name).toBe('Lunch');
		expect(saved().meals).toMatchObject([
			{ id: 'Soup', name: 'Soup', photos: meals[0].photos, ingredients: [{ name: 'Rice' }] },
			{ id: 'Bread', name: 'Toast', photos: meals[1].photos, ingredients: [{ name: 'Rice' }] }
		]);
	});

	it('corrects with the readable photos and the manual changes', async () => {
		fetchMock.mockResolvedValue(
			new Response(
				JSON.stringify({
					choices: [
						{
							message: {
								content: JSON.stringify({
									reply: 'Removed the butter.',
									meal_name: 'Plain rice',
									ingredients: [{ name: 'Rice', quantity: 200, unit: 'g', calories: 123 }]
								})
							}
						}
					]
				})
			)
		);
		show('edit', entry([meal('Lunch', [photo('a'), unreadable()])]));
		await page.getByRole('button', { name: /^Rice 200 g/ }).click();
		await page.getByLabelText('Calories (kcal)').fill('222');
		await page.getByLabelText('Something not right?').fill('No butter');
		await page.getByRole('button', { name: 'Update estimate' }).click();
		await expect.element(page.getByText('Removed the butter.')).toBeVisible();
		await expect.element(page.getByLabelText('Meal name')).toHaveValue('Plain rice');

		const body = String(fetchMock.mock.calls[0][1].body);
		expect(body).toContain('\\"calories\\":222');
		expect(body).toContain(photo('a').imageDataUrl);
		expect(body).not.toContain('stored-media');
		await save().click();
		expect(saved().meals[0].photos).toEqual([photo('a'), unreadable()]);
	});

	it('asks before discarding changes and before deleting', async () => {
		const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
		const cancel = vi.fn();
		show('edit', entry([meal('Lunch')]));
		mocks.leave?.({ cancel });
		expect(confirm).not.toHaveBeenCalled();
		await page.getByLabelText('Meal name').fill('Dinner');
		mocks.leave?.({ cancel });
		expect(cancel).toHaveBeenCalledOnce();

		await page.getByRole('button', { name: 'Delete' }).click();
		const dialog = page.getByRole('alertdialog', { name: 'Delete this meal?' });
		await dialog.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(dialog).not.toBeInTheDocument();
		expect(mocks.localOperation).not.toHaveBeenCalled();
		await page.getByRole('button', { name: 'Delete' }).click();
		await dialog.getByRole('button', { name: 'Delete meal' }).click();
		await expect
			.poll(() => mocks.goto.mock.calls[0])
			.toEqual(['/nutrition/log/2026-09-05', { replaceState: true }]);
		expect(mocks.localOperation.mock.calls).toEqual([
			['deleteNutritionEntry', { entryId: 'entry' }]
		]);
	});

	it('opens a photo full screen while its remove button keeps working', async () => {
		show('edit', entry([meal('Lunch', threePhotos())]));
		await page.getByRole('button', { name: 'View photo 2' }).click();
		await expect.element(position()).toHaveTextContent('2 of 3');
		await userEvent.keyboard('{Escape}');
		await expect.element(page.getByRole('button', { name: 'View photo 2' })).toHaveFocus();
		await page.getByRole('button', { name: 'Remove photo 2' }).click();
		await expect.element(viewer()).not.toBeInTheDocument();
		expect(document.querySelectorAll('ul[aria-label="Photos"] img')).toHaveLength(2);
	});
});

it.each(['log', 'view', 'edit'] as const)('fits the %s on a small screen', async (screen) => {
	await page.viewport(320, 568);
	show(screen, entry([meal('Overnight oats with blueberries', threePhotos()), meal('Bread')]));
	await expect
		.element(page.getByText('Lunch').or(page.getByText('Edit meal')).first())
		.toBeVisible();
	expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
	for (const control of document.querySelectorAll('button, a, input, textarea')) {
		const { width, height } = control.getBoundingClientRect();
		if (width) expect(Math.round(height), control.outerHTML).toBeGreaterThanOrEqual(44);
	}
});

function show(screen: 'log' | 'view' | 'edit', value: NutritionEntry) {
	component = mount(MealViewHarness, { target: document.body, props: { screen, entry: value } });
}

async function openPhoto(number: number) {
	show('view', entry([meal('Lunch', threePhotos())]));
	await page.getByRole('button', { name: `Open photo ${number} of 3` }).click();
	await expect.element(viewer()).toBeVisible();
	await settled();
}

function viewer() {
	return page.getByRole('dialog', { name: 'Meal photos' });
}

function position() {
	return viewer().getByRole('status');
}

function save() {
	return page.getByRole('button', { name: 'Save', exact: true });
}

function saved() {
	const [, input] = mocks.localOperation.mock.lastCall ?? [];
	return (input as { entry: NutritionEntry }).entry;
}

function image(name: string, scope: ParentNode = document) {
	const element = scope.querySelector<HTMLImageElement>(`img[alt="${name}"]`);
	if (!element) throw new Error(`${name} did not render`);
	return element;
}

function zoom(number: number) {
	const matrix = new DOMMatrix(
		getComputedStyle(image(`Meal photo ${number}`, viewer().element())).transform
	);
	return { scale: matrix.a, x: matrix.e, y: matrix.f };
}

async function expectWhole(number: number) {
	await settled();
	const element = image(`Meal photo ${number}`, viewer().element());
	const box = element.getBoundingClientRect();
	expect(getComputedStyle(element).objectFit).toBe('contain');
	expect(box.left).toBeCloseTo(0, 0);
	expect(box.right).toBeCloseTo(window.innerWidth, 0);
	expect(box.top).toBeGreaterThanOrEqual(0);
	expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
}

/** Waits for the opening of the viewer and for moving photos. */
function settled() {
	return new Promise((resolve) => setTimeout(resolve, 450));
}

type Fingers = Array<[number, number]>;

/** Sends real touches, moving every finger in a few steps. */
async function touch(from: Fingers, to: Fingers) {
	const steps = 5;
	await sendTouch('touchStart', from);
	for (let step = 1; step <= steps; step += 1) {
		await sendTouch(
			'touchMove',
			from.map(([x, y], finger) => [
				x + ((to[finger][0] - x) * step) / steps,
				y + ((to[finger][1] - y) * step) / steps
			])
		);
	}
	await sendTouch('touchEnd', []);
	await settled();
}

async function doubleTap() {
	for (let tap = 0; tap < 2; tap += 1) {
		await sendTouch('touchStart', [[195, 420]]);
		await sendTouch('touchEnd', []);
	}
	await settled();
}

function sendTouch(type: 'touchStart' | 'touchMove' | 'touchEnd', fingers: Fingers) {
	const frame = window.frameElement?.getBoundingClientRect();
	const scale = frame ? frame.width / window.innerWidth : 1;
	return cdp().send('Input.dispatchTouchEvent', {
		type,
		touchPoints: fingers.map(([x, y], id) => ({
			x: x * scale + (frame?.x ?? 0),
			y: y * scale + (frame?.y ?? 0),
			id
		}))
	});
}

async function chooseFile() {
	const input = document.querySelector<HTMLInputElement>('input[type="file"]');
	if (!input) throw new Error('The gallery input did not render');
	const bytes = Uint8Array.from(atob(photo('new').imageDataUrl.split(',')[1]), (value) =>
		value.charCodeAt(0)
	);
	await userEvent.upload(input, new File([bytes], 'new.png', { type: 'image/png' }));
}

function entry(meals: NutritionMeal[]): NutritionEntry {
	return {
		id: 'entry',
		date: '2026-09-05',
		name: 'Lunch',
		notes: '',
		createdAt: new Date('2026-09-05T12:30:00').toISOString(),
		thumbnail: '',
		totals,
		meals
	};
}

function meal(name: string, photos: NutritionPhoto[] = []): NutritionMeal {
	return {
		id: name,
		name,
		photos,
		totals,
		ingredients: [
			{
				id: `${name}-rice`,
				name: 'Rice',
				quantity: 200,
				unit: 'g',
				calories: 300,
				proteinG: 5,
				carbsG: 55,
				fatG: 6,
				notes: ''
			}
		]
	};
}

function threePhotos() {
	return [photo('a', 400, 300), photo('b', 300, 700), photo('c', 900, 300)];
}

function unreadable(): NutritionPhoto {
	return { id: 'lost', imageDataUrl: 'stored-media:lost', thumbnailDataUrl: '' };
}

function photo(id: string, width = 400, height = 300): NutritionPhoto {
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext('2d');
	if (!context) throw new Error('Canvas is unavailable');
	context.fillStyle = `hsl(${id.charCodeAt(0) * 40} 60% 50%)`;
	context.fillRect(0, 0, width, height);
	const imageDataUrl = canvas.toDataURL('image/png');
	return { id, imageDataUrl, thumbnailDataUrl: imageDataUrl };
}
