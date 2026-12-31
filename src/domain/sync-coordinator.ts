import { SyncFailure, classifyFailure } from './errors';
import {
	TRACKER_IDS,
	type MobileSyncStatus,
	type SyncContext,
	type PermissionCheck,
	type PermissionState,
	type SyncReport,
	type TrackerId,
	type TrackerSyncResult
} from './model';
import { reportOverall, staleTrackerIds } from './status';
import type { MobileRepository } from '../native/secure-repository';

export const DEFAULT_STALE_AFTER_MS = 15 * 60 * 1000;

export interface TrackerJob {
	checkPermission(): Promise<PermissionCheck>;
	collect(context: SyncContext, now: Date, fullHistory: boolean): Promise<unknown>;
	process(context: SyncContext, payload: unknown): Promise<void>;
}

export class SyncCoordinator {
	private activeSync?: Promise<void>;
	private pending: SyncRequest[] = [];

	constructor(
		private readonly repository: MobileRepository,
		private readonly jobs: Record<TrackerId, TrackerJob>,
		private readonly clock: () => Date = () => new Date(),
		private readonly loadEnabledTrackers: () => Promise<readonly TrackerId[]> = async () =>
			TRACKER_IDS
	) {}

	/** The user's own sync also reads the available history. */
	syncAll() {
		return this.sync(TRACKER_IDS, this.clock(), true);
	}

	syncStale(staleAfterMs = DEFAULT_STALE_AFTER_MS) {
		const now = this.clock();
		return Promise.all([this.repository.loadStatus(), this.loadEnabledTrackers()]).then(
			([status, enabled]) =>
				this.startSync(filterEnabled(staleTrackerIds(status, now, staleAfterMs), enabled), now)
		);
	}

	sync(trackers: readonly TrackerId[], now = this.clock(), fullHistory = false) {
		return this.loadEnabledTrackers().then((enabled) =>
			this.startSync(filterEnabled(trackers, enabled), now, fullHistory)
		);
	}

	private startSync(trackers: TrackerId[], now: Date, fullHistory = false): Promise<SyncReport> {
		if (!trackers.length) return Promise.resolve(emptyReport());
		return new Promise<SyncReport>((resolve, reject) => {
			this.pending.push({ trackers, now, fullHistory, resolve, reject });
			if (!this.activeSync) {
				this.activeSync = Promise.resolve()
					.then(() => this.drainSyncQueue())
					.finally(() => {
						this.activeSync = undefined;
						if (this.pending.length) {
							this.activeSync = Promise.resolve()
								.then(() => this.drainSyncQueue())
								.finally(() => (this.activeSync = undefined));
						}
					});
			}
		});
	}

	private async drainSyncQueue() {
		while (this.pending.length) {
			const requests = this.pending.splice(0);
			const trackers = [...new Set(requests.flatMap((request) => request.trackers))];
			const now = requests[0].now;
			const fullHistory = requests.some((request) => request.fullHistory);
			try {
				const report = await this.performSync(trackers, now, fullHistory);
				for (const request of requests) {
					const results = report.results.filter((result) =>
						request.trackers.includes(result.tracker)
					);
					request.resolve({ overall: reportOverall(results), results });
				}
			} catch (cause) {
				for (const request of requests) request.reject(cause);
			}
		}
	}

	private async performSync(trackers: TrackerId[], now: Date, fullHistory: boolean) {
		if (!trackers.length) return emptyReport();
		const status = await this.repository.loadStatus();
		const results = await this.resultsForTrackers(trackers, now, fullHistory);
		await this.repository.saveStatus(applyResults(status, results, now));
		return { overall: reportOverall(results), results } as SyncReport;
	}

	private async resultsForTrackers(trackers: TrackerId[], now: Date, fullHistory: boolean) {
		try {
			const context = await this.repository.loadSyncContext();
			return await Promise.all(
				trackers.map((tracker) => this.runTracker(tracker, context, now, fullHistory))
			);
		} catch (cause) {
			return trackerFailures(trackers, cause);
		}
	}

	private async runTracker(
		tracker: TrackerId,
		context: SyncContext,
		now: Date,
		fullHistory: boolean
	) {
		let permission: PermissionState = 'unknown';
		try {
			const check = await this.jobs[tracker].checkPermission();
			permission = check.state;
			if (permission !== 'granted') throw permissionFailure(permission);
			const payload = await this.jobs[tracker].collect(context, now, fullHistory);
			await this.jobs[tracker].process(context, payload);
			return successResult(tracker, permission, now);
		} catch (cause) {
			return failedResult(tracker, permission, cause);
		}
	}
}

type SyncRequest = {
	trackers: TrackerId[];
	now: Date;
	fullHistory: boolean;
	resolve: (report: SyncReport) => void;
	reject: (cause: unknown) => void;
};

function applyResults(
	status: MobileSyncStatus,
	results: TrackerSyncResult[],
	now: Date
): MobileSyncStatus {
	const next = copyStatus(status);
	for (const result of results) {
		const previous = status.trackers[result.tracker];
		next.trackers[result.tracker] = resultStatus(previous, result, now);
	}
	return next;
}

function resultStatus(
	previous: MobileSyncStatus['trackers'][TrackerId],
	result: TrackerSyncResult,
	now: Date
) {
	const attempt = { permission: result.permission, lastAttemptAt: now.toISOString() };
	if (result.outcome === 'success') {
		return { ...attempt, outcome: 'success' as const, lastSuccessAt: result.completedAt };
	}
	return { ...previous, ...attempt, outcome: 'failed' as const, failure: result.failure };
}

function copyStatus(status: MobileSyncStatus): MobileSyncStatus {
	return {
		version: 2,
		trackers: {
			steps: { ...status.trackers.steps },
			sleep: { ...status.trackers.sleep },
			screenTime: { ...status.trackers.screenTime }
		}
	};
}

function successResult(tracker: TrackerId, permission: PermissionState, now: Date) {
	return {
		tracker,
		outcome: 'success' as const,
		completedAt: now.toISOString(),
		permission
	};
}

function failedResult(tracker: TrackerId, permission: PermissionState, cause: unknown) {
	return { tracker, outcome: 'failed' as const, permission, failure: classifyFailure(cause) };
}

function trackerFailures(trackers: TrackerId[], cause: unknown) {
	return trackers.map((tracker) => failedResult(tracker, 'unknown', cause));
}

function permissionFailure(state: PermissionState) {
	const message =
		state === 'unavailable'
			? 'The Android data source is unavailable on this device.'
			: 'Android permission is required before this tracker can be processed.';
	return new SyncFailure('permission', message);
}

function filterEnabled(trackers: readonly TrackerId[], enabled: readonly TrackerId[]) {
	const enabledTrackers = new Set(enabled);
	return [...new Set(trackers)].filter((tracker) => enabledTrackers.has(tracker));
}

function emptyReport(): SyncReport {
	return { overall: 'idle', results: [] };
}
