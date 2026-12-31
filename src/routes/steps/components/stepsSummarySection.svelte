<script lang="ts">
import TrackerProgressSection from '$lib/components/tracker/TrackerProgressSection.svelte';
import { getTrackerColors } from '$lib/trackers/registry';

type Props = {
	steps: number;
	goal: number;
	sourceName: string | null;
};

let { steps, goal, sourceName }: Props = $props();
const colors = getTrackerColors('steps');
</script>

<div>
	<TrackerProgressSection
		value={steps}
		max={goal}
		displayValue={steps.toLocaleString()}
		formatValue={(value) => Math.round(value).toLocaleString()}
		secondaryText={`/ ${goal.toLocaleString()}`}
		label={`${steps} of ${goal} steps`}
		{colors}
	/>
	{#if sourceName}
		<p class="mt-3 text-center text-sm wrap-anywhere text-(--text-muted)" data-motion-item>
			Counted from {sourceName}
		</p>
	{/if}
</div>
