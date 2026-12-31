<script lang="ts">
import { tick } from 'svelte';
import { Check } from '@lucide/svelte';
import { Button } from '$lib/components/ui/button';
import { Field, FieldLabel } from '$lib/components/ui/field';
import { Spinner } from '$lib/components/ui/spinner';
import { Textarea } from '$lib/components/ui/textarea';
import MealProblem from './mealProblem.svelte';

const id = $props.id();

type Props = {
	value: string;
	busy: boolean;
	/** What the AI changed for the previous correction. */
	reply?: string;
	problem?: { message: string; needsKey?: boolean } | null;
	onsubmit: () => Promise<void>;
	oncancel: () => void;
};

let { value = $bindable(), busy, reply = '', problem = null, onsubmit, oncancel }: Props = $props();
let input = $state<HTMLTextAreaElement | null>(null);
let cancelButton = $state<HTMLElement | null>(null);

async function submit() {
	const updated = onsubmit();
	await tick();
	cancelButton?.focus();
	await updated;
	await tick();
	input?.focus({ preventScroll: true });
}
</script>

<div class="space-y-3">
	<Field>
		<FieldLabel for={id}>Something not right?</FieldLabel>
		<Textarea
			bind:ref={input}
			{id}
			bind:value
			maxlength={500}
			rows={2}
			disabled={busy}
			placeholder="Tell the AI, e.g. it was 200 g and without butter"
		/>
	</Field>
	{#if busy}
		<div class="flex items-center gap-3">
			<Spinner class="shrink-0" aria-hidden="true" />
			<p class="min-w-0 flex-1 text-sm">Updating the estimate…</p>
			<Button bind:ref={cancelButton} profile="plain" size="small" onclick={oncancel}>Cancel</Button>
		</div>
	{:else}
		{#if problem}<MealProblem {...problem} />{/if}
		{#if value.trim().length > 1}
			<Button profile="plain" size="medium" class="w-full" onclick={submit}>Update estimate</Button>
		{:else if reply}
			<p class="flex gap-2 text-sm text-(--text-muted)" role="status">
				<Check class="mt-0.5 size-4 shrink-0" aria-hidden="true" />{reply}
			</p>
		{/if}
	{/if}
</div>
