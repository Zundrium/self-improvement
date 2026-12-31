import { invalidate } from '$app/navigation';

export const APP_RESOURCES = {
	bootstrap: 'app:bootstrap',
	local: 'app:local',
	actionFeed: 'app:action-feed',
	profile: 'app:profile',
	gamification: 'app:gamification',
	tracker: (id: string) => `app:tracker:${id}` as const
} as const;

const RETURN_WINDOW_MS = 1_000;

type ResourceKey = `${string}:${string}`;

let refreshPromise: Promise<void> | undefined;
const queued = new Set<string>();

export function registerResources(
	depends: (...dependencies: ResourceKey[]) => void,
	...resources: ResourceKey[]
) {
	depends(...resources);
}

export function registerLocalData(
	depends: (...dependencies: ResourceKey[]) => void,
	tracker?: string
) {
	registerResources(
		depends,
		APP_RESOURCES.local,
		...(tracker ? [APP_RESOURCES.tracker(tracker)] : [])
	);
}

export function refreshAppData(...resources: ResourceKey[]) {
	// Bootstrap-affecting mutations can also change the active tracker projection.
	if (resources.includes(APP_RESOURCES.bootstrap)) queued.add(APP_RESOURCES.local);
	for (const resource of resources) queued.add(resource);
	if (!refreshPromise) {
		refreshPromise = new Promise<void>((resolve, reject) => {
			queueMicrotask(() => void runRefreshes({ resolve, reject }));
		});
	}
	return refreshPromise;
}

/** Returning to the app fires both a visibility and a resume event; both share one refresh. */
export function oncePerReturn(refresh: () => Promise<void>) {
	let startedAt = Number.NEGATIVE_INFINITY;
	let current = Promise.resolve();
	return () => {
		// The absolute difference keeps a clock that was set back from blocking refreshes.
		if (Math.abs(Date.now() - startedAt) < RETURN_WINDOW_MS) return current;
		startedAt = Date.now();
		current = refresh();
		return current;
	};
}

async function runRefreshes(completion: { resolve: () => void; reject: (cause: unknown) => void }) {
	try {
		while (queued.size) {
			const resources = [...queued];
			queued.clear();
			await invalidate((url) => resources.includes(url.href));
		}
		// Clear ownership in the same continuation as the final queue check.
		// A later request must start a new drain, never join an already-finished one.
		refreshPromise = undefined;
		completion.resolve();
	} catch (cause) {
		queued.clear();
		refreshPromise = undefined;
		completion.reject(cause);
	}
}
