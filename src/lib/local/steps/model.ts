import type { DatedData } from '$lib/trackers/model';

export type StepSource = { id: string; name: string };
export type StepSourceTotal = StepSource & { count: number };
/** A `sourceId` of null counts the source with the most steps on each day. */
export type StepsSettingsData = {
	dailyGoal: number;
	sourceId: string | null;
	sources: StepSource[];
};
export type StepsData = DatedData & {
	settings: StepsSettingsData;
	connection: { dailyGoal: number; lastReceivedAt: string | null } | null;
	isSynced: boolean;
	hasData: boolean;
	steps: number;
	sourceName: string | null;
	days: Array<{ date: string; count: number }>;
};

/** Sources are never added together: the fixed source counts, otherwise the highest one. */
export function countedStepSource(
	sources: readonly StepSourceTotal[],
	fixedId: string | null
): StepSourceTotal | undefined {
	return sources.find(({ id }) => id === fixedId) ?? sources.toSorted(byMostSteps)[0];
}

/** Days stored without source data keep their count. */
export function recountStepDays<T extends { count: number; sources: StepSourceTotal[] }>(
	days: readonly T[],
	fixedId: string | null
): T[] {
	return days.map((day) => ({
		...day,
		count: countedStepSource(day.sources, fixedId)?.count ?? day.count
	}));
}

/** Uses the newest device label, and adds the package name when sources share a label. */
export function knownStepSources(
	days: ReadonlyArray<{ sources: StepSource[] }>,
	fixedId: string | null
): StepSource[] {
	const names = new Map<string, string>(fixedId ? [[fixedId, fixedId]] : []);
	for (const { id, name } of days.flatMap(({ sources }) => sources))
		if (name !== id || !names.has(id)) names.set(id, name);
	const labels = [...names.values()];
	return [...names]
		.map(([id, name]) => ({
			id,
			name: labels.filter((label) => label === name).length > 1 ? `${name} (${id})` : name
		}))
		.sort((left, right) => left.name.localeCompare(right.name));
}

function byMostSteps(left: StepSourceTotal, right: StepSourceTotal) {
	return right.count - left.count || (left.id < right.id ? -1 : 1);
}
