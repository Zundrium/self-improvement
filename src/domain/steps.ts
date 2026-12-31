import type { LocalDayRange } from './day-ranges';
import { validationFailure } from './errors';
import { payloadAppVersion, payloadTimestamp } from './payload-validation';
import type { StepsPayload } from './payloads';

const MAX_SOURCE_LENGTH = 255;
const MAX_DAILY_STEPS = 1_000_000;
export const STEP_HISTORY_DAYS = 365;

export type StepRecord = {
	value: number;
	startDate: string;
	endDate: string;
	sourceId?: string;
	sourceName?: string;
};

type StepInterval = { start: number; end: number; count: number; name: string };
type SourceIntervals = { id: string; name: string; intervals: StepInterval[] };

export function buildStepsPayload(
	records: StepRecord[],
	days: LocalDayRange[],
	timestamp: Date,
	appVersion: string
): StepsPayload {
	validateDays(days);
	const collectedAt = payloadTimestamp(timestamp);
	const sources = groupBySource(records);
	return {
		timestamp: collectedAt,
		app_version: payloadAppVersion(appVersion),
		steps: [...days].sort(byDate).map((range) => ({
			start_time: range.start,
			end_time: stepEnd(range, timestamp, collectedAt),
			sources: daySources(sources, range)
		}))
	};
}

function groupBySource(records: StepRecord[]): SourceIntervals[] {
	const sources = new Map<string, StepInterval[]>();
	for (const record of records) {
		const id = validSourceId(record.sourceId);
		const interval = toInterval(record, id);
		const intervals = sources.get(id);
		if (intervals) intervals.push(interval);
		else sources.set(id, [interval]);
	}
	return [...sources].map(([id, intervals]) => ({
		id,
		name: sourceName(id, intervals),
		intervals: intervals.sort((left, right) => left.start - right.start)
	}));
}

function toInterval(record: StepRecord, id: string): StepInterval {
	const start = Date.parse(record.startDate);
	const end = Date.parse(record.endDate);
	if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) throw validationFailure();
	if (!Number.isSafeInteger(record.value) || record.value < 0) throw validationFailure();
	// A record shorter than a millisecond still needs a duration to keep its steps.
	return {
		start,
		end: Math.max(end, start + 1),
		count: record.value,
		name: record.sourceName?.trim().slice(0, MAX_SOURCE_LENGTH) || id
	};
}

/** One app can store several devices; the device label with the most steps names the source. */
function sourceName(id: string, intervals: StepInterval[]) {
	const totals = new Map<string, number>();
	for (const { name, count } of intervals)
		if (name !== id) totals.set(name, (totals.get(name) ?? 0) + count);
	const [most] = [...totals].sort(
		([leftName, left], [rightName, right]) => right - left || (leftName < rightName ? -1 : 1)
	);
	return most?.[0] ?? id;
}

function daySources(sources: SourceIntervals[], range: LocalDayRange) {
	return sources.flatMap(({ id, name, intervals }) => {
		const count = Math.round(stepsWithin(intervals, range));
		if (count > MAX_DAILY_STEPS) throw validationFailure();
		return count ? [{ id, name, count }] : [];
	});
}

/** Counts each stretch of time once, at the highest rate among the records that cover it. */
function stepsWithin(intervals: StepInterval[], range: LocalDayRange) {
	const inRange = intervals.filter(
		({ start, end }) => end > range.startMilliseconds && start < range.endMilliseconds
	);
	const boundaries = [
		...new Set(
			inRange.flatMap(({ start, end }) => [
				Math.max(start, range.startMilliseconds),
				Math.min(end, range.endMilliseconds)
			])
		)
	].sort((left, right) => left - right);
	let active: StepInterval[] = [];
	let next = 0;
	let total = 0;
	for (let index = 0; index < boundaries.length - 1; index += 1) {
		const from = boundaries[index];
		while (next < inRange.length && inRange[next].start <= from) active.push(inRange[next++]);
		active = active.filter(({ end }) => end > from);
		const highestRate = Math.max(
			0,
			...active.map(({ start, end, count }) => count / (end - start))
		);
		total += highestRate * (boundaries[index + 1] - from);
	}
	return total;
}

function stepEnd(range: LocalDayRange, timestamp: Date, collectedAt: string) {
	const collectionMilliseconds = timestamp.getTime();
	return collectionMilliseconds >= range.startMilliseconds &&
		collectionMilliseconds <= range.endMilliseconds
		? collectedAt
		: range.end;
}

function validSourceId(value = '') {
	const id = value.trim();
	if (!id || id.length > MAX_SOURCE_LENGTH) throw validationFailure();
	return id;
}

function validateDays(days: LocalDayRange[]) {
	if (days.length > 7) throw validationFailure();
	if (new Set(days.map(({ date }) => date)).size !== days.length) throw validationFailure();
}

function byDate(left: LocalDayRange, right: LocalDayRange) {
	return left.date < right.date ? -1 : left.date > right.date ? 1 : 0;
}
