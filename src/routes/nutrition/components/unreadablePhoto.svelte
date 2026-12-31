<script lang="ts">
import { ImageOff } from '@lucide/svelte';
import { cn } from '$lib/utils';

let { class: className }: { class?: string } = $props();
</script>

<div class={cn('flex size-full flex-col items-center justify-center gap-2 p-2 text-center', className)}>
	<ImageOff class="size-6 shrink-0" aria-hidden="true" />
	<p>Photo can’t be shown</p>
</div>
