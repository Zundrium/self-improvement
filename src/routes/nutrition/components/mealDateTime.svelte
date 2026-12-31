<script lang="ts">
import { ChevronDown, Clock } from '@lucide/svelte';
import { Field, FieldLabel } from '$lib/components/ui/field';
import { Input } from '$lib/components/ui/input';
import { Pressable } from '$lib/components/ui/pressable';
import { fullDateLabel } from '$lib/dateFormatting';
import { todayIso } from '$lib/utils';

let { date = $bindable(), time = $bindable() }: { date: string; time: string } = $props();
const id = $props.id();
let open = $state(false);
const today = todayIso();
const label = $derived(
	date && time ? `${dayLabel(date)}, ${timeLabel(time)}` : 'Choose a date and time'
);

function dayLabel(value: string) {
	return value === today ? 'Today' : fullDateLabel(value);
}

function timeLabel(value: string) {
	return new Date(`2000-01-01T${value}`).toLocaleTimeString('en-US', {
		hour: 'numeric',
		minute: '2-digit'
	});
}
</script>

<div>
	<Pressable
		class="min-h-11 w-full items-center gap-2 rounded-2xl text-left text-sm"
		aria-expanded={open}
		aria-controls={id}
		onclick={() => (open = !open)}
	>
		<Clock class="size-4 shrink-0 text-(--text-muted)" aria-hidden="true" />
		<span class="min-w-0 flex-1">{label}</span>
		<span class="text-(--text-muted)">Change<span class="sr-only"> date and time</span></span>
		<ChevronDown
			class="size-4 shrink-0 text-(--text-muted) {open ? 'rotate-180' : ''}"
			aria-hidden="true"
		/>
	</Pressable>
	<div {id} class="grid grid-cols-1 gap-3 pt-2 min-[22rem]:grid-cols-2" hidden={!open}>
		<Field>
			<FieldLabel for="{id}-date">Date</FieldLabel>
			<Input id="{id}-date" class="h-11" type="date" max={today} bind:value={date} />
		</Field>
		<Field>
			<FieldLabel for="{id}-time">Time</FieldLabel>
			<Input id="{id}-time" class="h-11" type="time" bind:value={time} />
		</Field>
	</div>
</div>
