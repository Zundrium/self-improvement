<script lang="ts">
import { CircleAlert, KeyRound } from '@lucide/svelte';
import { Alert, AlertDescription } from '$lib/components/ui/alert';

let { message, needsKey = false }: { message: string; needsKey?: boolean } = $props();
</script>

{#if needsKey}
	<Alert>
		<KeyRound aria-hidden="true" />
		<AlertDescription>
			AI estimates need an OpenRouter key.
			<a class="inline-flex min-h-11 items-center font-medium underline underline-offset-4" href="/profile?tab=general">Add your key</a>
		</AlertDescription>
	</Alert>
{:else}
	<Alert variant="destructive">
		<CircleAlert aria-hidden="true" />
		<AlertDescription>{message}</AlertDescription>
	</Alert>
{/if}
