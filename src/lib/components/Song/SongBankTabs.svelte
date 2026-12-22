<script lang="ts">
	import PillTabs from '../PillTabs/PillTabs.svelte';
	import { projectStore } from '../../stores/project.svelte';

	let {
		activeSongIndex,
		onSelect
	}: {
		activeSongIndex: number;
		onSelect?: (songIndex: number) => void;
	} = $props();

	const tabs = $derived(
		projectStore.songs.map((_, index) => ({ id: String(index), label: `AY ${index + 1}` }))
	);
</script>

{#if projectStore.hasSongBanks}
	<div
		class="flex shrink-0 items-center gap-2 border-b border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] px-3 py-1.5">
		<span class="text-xs text-[var(--color-app-text-muted)]">Editing</span>
		<PillTabs
			activeTabId={String(activeSongIndex)}
			{tabs}
			size="sm"
			onSelect={(id) => onSelect?.(Number(id))} />
	</div>
{/if}
