<script lang="ts">
import type { PageProps } from './$types';
import EditEntry from './components/editEntry.svelte';

let { data }: PageProps = $props();
</script>

<svelte:head><title>Edit meal · Self Improvement</title></svelte:head>

{#key data.entry.id}<EditEntry entry={data.entry} />{/key}
