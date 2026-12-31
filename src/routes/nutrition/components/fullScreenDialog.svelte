<script lang="ts">
import type { Snippet } from 'svelte';
import { Dialog, DialogContent, DialogTitle } from '$lib/components/ui/dialog';

type Props = {
	open: boolean;
	title: string;
	onCloseAutoFocus: (event: Event) => void;
	children: Snippet;
};

let { open = $bindable(), title, onCloseAutoFocus, children }: Props = $props();
</script>

<Dialog bind:open>
	<DialogContent
		class="inset-0 top-0 left-0 z-[90] h-dvh max-h-none w-full max-w-none translate-x-0 translate-y-0 gap-0 overflow-hidden rounded-none bg-(--app-overlay-color) p-0 pt-(--app-safe-area-inset-top) pb-(--app-safe-area-inset-bottom) text-(--app-on-color) shadow-none"
		showCloseButton={false}
		{onCloseAutoFocus}
	>
		<DialogTitle class="sr-only">{title}</DialogTitle>
		{@render children()}
	</DialogContent>
</Dialog>
