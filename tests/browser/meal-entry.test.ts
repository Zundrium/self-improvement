import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { mount, unmount } from 'svelte';
import { dismissTopOverlay } from '$native/back-navigation';
import NutritionTrackHarness from './NutritionTrackHarness.svelte';
import '../../src/routes/global.css';

const mocks = vi.hoisted(() => ({
	apiKey: 'test-key',
	leave: undefined as ((navigation: { cancel: () => void }) => void) | undefined,
	localOperation: vi.fn<(operation: string, input: unknown) => Promise<unknown>>(),
	goto: vi.fn(() => Promise.resolve())
}));

vi.mock('$lib/api', () => ({ localOperation: mocks.localOperation }));
vi.mock('$lib/local/secrets', () => ({
	localSecretStore: { openRouterApiKey: () => Promise.resolve(mocks.apiKey) }
}));
vi.mock('$app/navigation', () => ({
	beforeNavigate: (callback: typeof mocks.leave) => (mocks.leave = callback),
	goto: mocks.goto
}));

type SavedEntry = {
	date: string;
	time: string;
	name: string;
	notes: string;
	meals: Array<{
		photos: Array<Record<string, string>>;
		ingredients: Array<{ name: string; calories: number }>;
	}>;
};

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const tracks: MediaStreamTrack[] = [];
let component: ReturnType<typeof mount>;

beforeEach(async () => {
	await page.viewport(390, 844);
	mocks.apiKey = 'test-key';
	mocks.localOperation.mockReset().mockResolvedValue({});
	mocks.goto.mockReset().mockResolvedValue(undefined);
	fetchMock.mockReset();
	vi.stubGlobal('fetch', fetchMock);
	vi.spyOn(navigator.mediaDevices, 'getUserMedia').mockImplementation(cameraStream);
	component = mount(NutritionTrackHarness, { target: document.body });
});

afterEach(async () => {
	await unmount(component);
	document.body.innerHTML = '';
	tracks.length = 0;
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('meal entry', () => {
	it('estimates the photo and the details together, once, when asked', async () => {
		fetchMock.mockResolvedValue(estimate());
		await chooseFiles(await photo('a.png'));
		await expect.element(page.getByRole('img', { name: 'Meal photo 1' })).toBeVisible();
		await page.getByLabelText('Add details (optional)').fill('200 g, half the pack');
		expect(fetchMock).not.toHaveBeenCalled();

		await button('Estimate meal').click();

		await expect.element(page.getByLabelText('Meal name')).toHaveValue('Rice bowl');
		expect(fetchMock).toHaveBeenCalledOnce();
		expect(sentPhotos()).toHaveLength(1);
		expect(sentText()).toContain('200 g, half the pack');
	});

	it('takes several photos in a row, keeps their order and releases the camera', async () => {
		fetchMock.mockResolvedValue(estimate());
		await button('Take photo').click();
		for (const count of [1, 2, 3]) {
			await camera().getByRole('button', { name: 'Take photo' }).click();
			await expect.element(camera().getByText(`${count} of 4 photos`)).toBeVisible();
		}
		expect(tracks.map(({ readyState }) => readyState)).toEqual(['live']);
		const taken = photoSources(camera().element());
		expect(new Set(taken).size).toBe(3);

		await camera().getByRole('button', { name: 'Done' }).click();

		await expect.poll(() => tracks.map(({ readyState }) => readyState)).toEqual(['ended']);
		await button('Estimate meal').click();
		await button('Save meal').click();
		expect(saved().meals[0].photos.map(({ thumbnailDataUrl }) => thumbnailDataUrl)).toEqual(taken);
		expect(sentPhotos()).toHaveLength(3);
		expect(Object.keys(saved().meals[0].photos[0])).toEqual(['imageDataUrl', 'thumbnailDataUrl']);
	});

	it('flashes for every photo and removes one without leaving the camera', async () => {
		const animate = vi.spyOn(Element.prototype, 'animate');
		const flashes = () =>
			animate.mock.contexts.filter((node) => (node as Element).matches('[data-camera-flash]'));
		await button('Take photo').click();
		const shutter = camera().getByRole('button', { name: 'Take photo' });
		for (const count of [1, 2, 3, 4]) {
			await shutter.click();
			await expect.element(camera().getByText(`${count} of 4 photos`)).toBeVisible();
			expect(flashes()).toHaveLength(count);
		}
		await expect.element(shutter).toBeDisabled();
		const taken = photoSources(camera().element());

		await camera().getByRole('button', { name: 'Remove photo 2' }).click();

		expect(photoSources(camera().element())).toEqual([taken[0], taken[2], taken[3]]);
		await expect.element(shutter).toBeEnabled();
		await expect.element(shutter).toHaveFocus();
	});

	it('shows its title and actions in the shared bars, with the actions on one row', async () => {
		await page.viewport(320, 568);
		await expect.element(page.getByRole('heading', { name: 'Add a meal', level: 1 })).toBeVisible();
		await expect
			.element(page.getByRole('link', { name: 'Close' }))
			.toHaveAttribute('href', '/nutrition/log/2026-09-05');
		const actions = [...document.querySelectorAll<HTMLElement>('[data-bottom-action-bar] button')];
		expect(actions).toHaveLength(4);
		expect(new Set(actions.map((action) => action.getBoundingClientRect().top)).size).toBe(1);
		for (const action of actions)
			expect(action.scrollWidth, action.outerHTML).toBeLessThanOrEqual(action.clientWidth);
		await button('Enter manually').click();
		await expect
			.element(page.getByRole('heading', { name: 'Enter your meal', level: 1 }))
			.toBeVisible();
	});

	it('closes and releases the camera with Android Back and keeps the photo', async () => {
		await button('Take photo').click();
		await camera().getByRole('button', { name: 'Take photo' }).click();
		expect(dismissTopOverlay()).toBe(true);
		await expect.poll(() => tracks.map(({ readyState }) => readyState)).toEqual(['ended']);
		expect(photoSources()).toHaveLength(1);
		await expect.poll(() => dismissTopOverlay()).toBe(false);
	});

	it('releases the camera in the background and restarts it on return', async () => {
		await button('Take photo').click();
		await expect.element(camera().getByRole('button', { name: 'Take photo' })).toBeEnabled();
		setHidden(true);
		expect(tracks.map(({ readyState }) => readyState)).toEqual(['ended']);
		setHidden(false);
		await expect.poll(() => tracks.map(({ readyState }) => readyState)).toEqual(['ended', 'live']);
	});

	it('explains an unavailable camera and offers the gallery', async () => {
		vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValue(
			new DOMException('denied', 'NotAllowedError')
		);
		await button('Take photo').click();
		await expect.element(page.getByText('Camera unavailable')).toBeVisible();
		await expect.element(button('Open gallery')).toBeVisible();
	});

	it('keeps the photos that fit and names the rest', async () => {
		await chooseFiles(...(await Promise.all(['a', 'b', 'c', 'd', 'e', 'f'].map(photo))));
		await expect
			.element(page.getByText('A meal can have 4 photos, so 2 were not added.'))
			.toBeVisible();
		expect(photoSources()).toHaveLength(4);
		await expect.element(button('Take photo')).toBeDisabled();
		await expect.element(button('Gallery')).toBeDisabled();

		await button('Remove photo 2').click();
		expect(photoSources()).toHaveLength(3);
		await expect.element(button('Take photo')).toHaveFocus();
	});

	it('opens a photo full screen while composing and reviewing', async () => {
		await chooseFiles(await photo('a.png'));
		await button('Enter manually').click();
		for (const next of ['Edit photos or details', 'Remove photo 1']) {
			await button('View photo 1').click();
			const viewer = page.getByRole('dialog', { name: 'Meal photos' });
			await expect.element(viewer).toBeVisible();
			expect(dismissTopOverlay()).toBe(true);
			await expect.element(viewer).not.toBeInTheDocument();
			await expect.element(button('View photo 1')).toHaveFocus();
			await button(next).click();
		}
		expect(photoSources()).toHaveLength(0);
	});

	it('keeps readable photos when one file is broken', async () => {
		await chooseFiles(
			await photo('a.png'),
			new File(['text'], 'broken.jpg', { type: 'image/jpeg' }),
			await photo('b.png')
		);
		await expect.element(page.getByText('Could not read broken.jpg.')).toBeVisible();
		expect(photoSources()).toHaveLength(2);
	});

	it('keeps photos and details through cancel and failure', async () => {
		fetchMock.mockImplementationOnce(pendingUntilAborted);
		await chooseFiles(await photo('a.png'));
		await page.getByLabelText('Add details (optional)').fill('With butter');
		await button('Estimate meal').click();
		await expect.element(button('Cancel')).toHaveFocus();
		await button('Cancel').click();
		expect(fetchMock.mock.calls[0][1].signal?.aborted).toBe(true);
		await expect.element(button('Estimate meal')).toHaveFocus();

		fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		await button('Estimate meal').click();
		await expect.element(page.getByRole('alert')).toHaveTextContent('Check your connection');
		await expect.element(button('Enter manually')).toBeVisible();
		await expect.element(page.getByLabelText('Add details (optional)')).toHaveValue('With butter');

		fetchMock.mockResolvedValueOnce(estimate());
		await button('Try again').click();
		await expect.element(page.getByLabelText('Meal name')).toHaveValue('Rice bowl');
		expect(sentPhotos(2)).toHaveLength(1);
		expect(sentText(2)).toContain('With butter');
	});

	it('stops a request in the background without losing the meal', async () => {
		fetchMock.mockImplementationOnce(pendingUntilAborted);
		await page.getByLabelText('Add details (optional)').fill('Rice');
		await button('Estimate meal').click();
		await expect.element(button('Cancel')).toBeVisible();
		setHidden(true);
		setHidden(false);
		expect(fetchMock.mock.calls[0][1].signal?.aborted).toBe(true);
		await expect.element(button('Try again')).toBeVisible();
		await expect.element(page.getByLabelText('Add details (optional)')).toHaveValue('Rice');
	});

	it('edits an ingredient in place and saves the shown values once', async () => {
		await estimateRice();
		await expect.element(page.getByLabelText('Meal totals')).toHaveTextContent('300 kcal');
		await button(/^Rice 200 g/).click();
		await page.getByLabelText('Calories (kcal)').fill('150');
		await expect.element(page.getByLabelText('Meal totals')).toHaveTextContent('200 kcal');
		await button('Done').click();
		await button(/^Butter 10 g/).click();
		await button('Remove').click();
		await button('Add ingredient').click();
		await expect.element(page.getByLabelText('Name', { exact: true })).toHaveFocus();
		await page.getByLabelText('Calories (kcal)').fill('25');
		await expect.element(page.getByLabelText('Meal totals')).toHaveTextContent('175 kcal');
		await button(/^Change|Change date and time/).click();
		await page.getByLabelText('Date', { exact: true }).fill('2026-09-04');
		await page.getByLabelText('Time', { exact: true }).fill('08:15');

		let finishSave: () => void = () => {};
		mocks.localOperation.mockReturnValue(new Promise<void>((resolve) => (finishSave = resolve)));
		mocks.goto.mockRejectedValueOnce(new Error('Navigation failed'));
		const save = button('Save meal').element() as HTMLButtonElement;
		save.click();
		save.click();
		finishSave();
		await button('Open food log').click();

		expect(mocks.localOperation).toHaveBeenCalledOnce();
		expect(saved()).toMatchObject({
			date: '2026-09-04',
			time: '08:15',
			name: 'Rice bowl',
			notes: 'Rice with butter'
		});
		expect(saved().meals[0].ingredients.map(({ name, calories }) => ({ name, calories }))).toEqual([
			{ name: 'Rice', calories: 150 },
			{ name: 'Ingredient 2', calories: 25 }
		]);
		expect(mocks.goto).toHaveBeenCalledTimes(2);
	});

	it('sends manual changes along with a correction and keeps them when it fails', async () => {
		await estimateRice();
		await button(/^Rice 200 g/).click();
		await page.getByLabelText('Calories (kcal)').fill('123');
		await page.getByLabelText('Unit').fill('scoop');
		fetchMock.mockResolvedValueOnce(new Response('', { status: 500 }));
		await page.getByLabelText('Something not right?').fill('No butter');
		await button('Update estimate').click();
		await expect.element(page.getByRole('alert')).toHaveTextContent('error (500)');
		await expect.element(page.getByLabelText('Calories (kcal)')).toHaveValue(123);
		await expect.element(page.getByLabelText('Something not right?')).toHaveValue('No butter');

		fetchMock.mockResolvedValueOnce(
			answer({
				reply: 'Removed the butter.',
				meal_name: 'Plain rice',
				ingredients: [{ name: 'Rice', quantity: 200, unit: 'g', calories: 123 }]
			})
		);
		await button('Update estimate').click();
		await expect.element(page.getByText('Removed the butter.')).toBeVisible();
		await expect.element(page.getByLabelText('Meal totals')).toHaveTextContent('123 kcal');
		expect(sentText(2)).toContain('"calories":123');
		expect(sentText(2)).toContain('"unit":"scoop"');
		expect(sentText(2)).toContain('No butter');
	});

	it('goes back for another photo without losing the edited meal', async () => {
		await estimateRice();
		await page.getByLabelText('Meal name').fill('My lunch');
		await button('Edit photos or details').click();
		await chooseFiles(await photo('a.png'));
		await button('Estimate again').click();
		await page.getByRole('button', { name: 'Keep my changes' }).click();
		expect(fetchMock).toHaveBeenCalledOnce();
		await button('Back to meal').click();
		await expect.element(page.getByLabelText('Meal name')).toHaveValue('My lunch');
		await button('Save meal').click();
		expect(saved().meals[0].photos).toHaveLength(1);
	});

	it('works without a key and keeps the photos for manual entry', async () => {
		mocks.apiKey = '';
		await chooseFiles(await photo('a.png'));
		await page.getByLabelText('Add details (optional)').fill('Half the pack');
		await button('Estimate meal').click();
		await expect
			.element(page.getByRole('link', { name: 'Add your key' }))
			.toHaveAttribute('href', '/profile?tab=general');
		expect(fetchMock).not.toHaveBeenCalled();

		await button('Enter manually').click();
		await button('Save meal').click();
		await expect.element(page.getByRole('alert')).toHaveTextContent('Add an ingredient');
		await page.getByLabelText('Name', { exact: true }).fill('Bread');
		await page.getByLabelText('Calories (kcal)').fill('240');
		await button('Save meal').click();
		expect(saved()).toMatchObject({
			name: 'Meal',
			notes: 'Half the pack',
			meals: [{ ingredients: [{ name: 'Bread', calories: 240 }] }]
		});
		expect(saved().meals[0].photos).toHaveLength(1);
	});

	it('asks before leaving an unsaved meal only', async () => {
		const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
		const cancel = vi.fn();
		mocks.leave?.({ cancel });
		expect(confirm).not.toHaveBeenCalled();
		await page.getByLabelText('Add details (optional)').fill('Rice');
		mocks.leave?.({ cancel });
		expect(cancel).toHaveBeenCalledOnce();
		await button('Enter manually').click();
		await page.getByLabelText('Name', { exact: true }).fill('Rice');
		await button('Save meal').click();
		await expect.poll(() => mocks.goto.mock.calls.length).toBe(1);
		mocks.leave?.({ cancel });
		expect(cancel).toHaveBeenCalledOnce();
	});

	it('fits a small screen with controls that are easy to touch', async () => {
		await page.viewport(320, 568);
		await chooseFiles(await photo('a.png'));
		await expect.element(page.getByRole('img', { name: 'Meal photo 1' })).toBeVisible();
		expectTouchable();
		fetchMock.mockResolvedValue(estimate());
		await button('Estimate meal').click();
		await button(/^Rice 200 g/).click();
		expectTouchable();
	});
});

function button(name: string | RegExp) {
	return page.getByRole('button', { name, exact: typeof name === 'string' });
}

function camera() {
	return page.getByRole('dialog', { name: 'Take photos' });
}

function photoSources(scope: ParentNode = document) {
	return [...scope.querySelectorAll<HTMLImageElement>('ul[aria-label="Photos"] img')].map(
		({ src }) => src
	);
}

function saved() {
	return mocks.localOperation.mock.calls[0][1] as SavedEntry;
}

function sentContent(call: number) {
	const body = JSON.parse(String(fetchMock.mock.calls[call][1].body));
	return body.messages[1].content as Array<{ type: string; text?: string }>;
}

function sentPhotos(call = 0) {
	return sentContent(call).filter(({ type }) => type === 'image_url');
}

function sentText(call = 0) {
	return sentContent(call).at(-1)?.text;
}

async function estimateRice() {
	fetchMock.mockResolvedValueOnce(estimate());
	await page.getByLabelText('Add details (optional)').fill('Rice with butter');
	await button('Estimate meal').click();
	await expect.element(page.getByLabelText('Meal name')).toHaveValue('Rice bowl');
}

function estimate() {
	return answer({
		meal_name: 'Rice bowl',
		ingredients: [
			{ name: 'Rice', quantity: 200, unit: 'g', calories: 250, protein_g: 5, carbs_g: 55 },
			{ name: 'Butter', quantity: 10, unit: 'g', calories: 50, fat_g: 6 }
		]
	});
}

function answer(meal: Record<string, unknown>) {
	return new Response(
		JSON.stringify({ choices: [{ message: { content: JSON.stringify(meal) } }] })
	);
}

function pendingUntilAborted(_url: string, { signal }: RequestInit) {
	return new Promise<Response>((_resolve, reject) =>
		signal?.addEventListener('abort', () => reject(signal.reason))
	);
}

function setHidden(hidden: boolean) {
	vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden);
	document.dispatchEvent(new Event('visibilitychange'));
}

async function chooseFiles(...files: File[]) {
	const input = document.querySelector<HTMLInputElement>('input[type="file"]');
	if (!input) throw new Error('The gallery input did not render');
	await userEvent.upload(input, files);
}

async function photo(name: string) {
	const canvas = document.createElement('canvas');
	canvas.width = 400;
	canvas.height = 300;
	paint(canvas, `hsl(${name.charCodeAt(0) * 40} 80% 50%)`);
	const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
	return new File([blob as Blob], name, { type: 'image/png' });
}

/** A camera whose picture keeps changing, so every photo is different. */
function cameraStream() {
	const canvas = document.createElement('canvas');
	canvas.width = 640;
	canvas.height = 480;
	let frame = 0;
	const timer = setInterval(() => paint(canvas, `hsl(${(frame++ * 37) % 360} 80% 50%)`), 20);
	paint(canvas, 'seagreen');
	const stream = canvas.captureStream(30);
	const [track] = stream.getVideoTracks();
	const stop = track.stop.bind(track);
	track.stop = () => {
		clearInterval(timer);
		stop();
	};
	tracks.push(track);
	return Promise.resolve(stream);
}

function paint(canvas: HTMLCanvasElement, color: string) {
	const context = canvas.getContext('2d');
	if (!context) throw new Error('Canvas is unavailable');
	context.fillStyle = color;
	context.fillRect(0, 0, canvas.width, canvas.height);
}

function expectTouchable() {
	expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
	const controls = [...document.querySelectorAll<HTMLElement>('button, input, textarea, a')]
		.map((element) => ({ element, box: element.getBoundingClientRect() }))
		.filter(({ box }) => box.width > 0);
	for (const { element, box } of controls) {
		expect(Math.round(box.height), element.outerHTML).toBeGreaterThanOrEqual(44);
		expect(Math.round(box.right), element.outerHTML).toBeLessThanOrEqual(320);
	}
}
