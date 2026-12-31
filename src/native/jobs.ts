import { rollingLocalDayRanges } from '../domain/day-ranges';
import type { StepsPayload } from '../domain/payloads';
import type { SyncContext, TrackerId } from '../domain/model';
import { buildScreenTimePayload } from '../domain/screen-time';
import { buildSleepPayload } from '../domain/sleep';
import { buildStepsPayload } from '../domain/steps';
import type { TrackerJob } from '../domain/sync-coordinator';
import { ingestNativePayload } from '$lib/local/native-processing';
import { getAppVersion } from './app';
import { AndroidHealthAdapter } from './health';
import { AndroidUsageAdapter } from './usage';

const DAYS_PER_READ = 7;

export function createNativeTrackerJobs(
	health = new AndroidHealthAdapter(),
	usage = new AndroidUsageAdapter(),
	process = ingestNativePayload
): Record<TrackerId, TrackerJob> {
	return {
		steps: trackerJob(
			'steps',
			() => health.checkPermission(),
			(context, now, fullHistory) => collectSteps(health, context, now, fullHistory),
			process
		),
		sleep: trackerJob(
			'sleep',
			() => usage.checkPermission(),
			(context, now) => collectSleep(usage, context, now),
			process
		),
		screenTime: trackerJob(
			'screenTime',
			() => usage.checkPermission(),
			(context, now) => collectScreenTime(usage, context, now),
			process
		)
	};
}

/** Reads a week at a time, so a year of records is never in memory at once. */
async function collectSteps(
	health: AndroidHealthAdapter,
	context: SyncContext,
	now: Date,
	fullHistory: boolean
): Promise<StepsPayload> {
	const totalDays = fullHistory ? await health.availableHistoryDays() : DAYS_PER_READ;
	const days = rollingLocalDayRanges(now, context.timeZone, totalDays);
	const version = await getAppVersion();
	const steps: StepsPayload['steps'] = [];
	for (let index = 0; index < days.length; index += DAYS_PER_READ) {
		const week = days.slice(index, index + DAYS_PER_READ);
		const records = await health.readStepRecords(week, now);
		steps.push(...buildStepsPayload(records, week, now, version).steps);
	}
	return { timestamp: now.toISOString(), app_version: version, steps };
}

async function collectSleep(usage: AndroidUsageAdapter, context: SyncContext, now: Date) {
	const days = rollingLocalDayRanges(now, context.timeZone, 2);
	const [events, version] = await Promise.all([
		usage.readActivityEvents(days, now),
		getAppVersion()
	]);
	return buildSleepPayload(events, days, now, version);
}

async function collectScreenTime(usage: AndroidUsageAdapter, context: SyncContext, now: Date) {
	const days = rollingLocalDayRanges(now, context.timeZone);
	const [stats, version] = await Promise.all([usage.readDailyUsage(days, now), getAppVersion()]);
	return buildScreenTimePayload(stats, now, version);
}

function trackerJob(
	tracker: TrackerId,
	checkPermission: TrackerJob['checkPermission'],
	collect: TrackerJob['collect'],
	process: (tracker: TrackerId, context: SyncContext, payload: unknown) => Promise<void>
): TrackerJob {
	return {
		checkPermission,
		collect,
		process: (context, payload) => process(tracker, context, payload)
	};
}
