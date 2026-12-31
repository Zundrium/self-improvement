<script lang="ts">
import { untrack } from 'svelte';
import { type PageTitleContent, usePageTitleState } from './page-title-context.svelte';

type Props = Omit<PageTitleContent, 'closeLabel'> & { closeLabel?: string };

let { title, closeLabel = 'Close', closeHref, onclose }: Props = $props();
const state = usePageTitleState();
const id = Symbol('page-title');

$effect(() => {
	state.show(id, { title, closeLabel, closeHref, onclose });
	return () => untrack(() => state.hide(id));
});
</script>
