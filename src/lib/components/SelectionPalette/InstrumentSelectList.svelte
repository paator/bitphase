<script lang="ts">
	import { filterInstrumentsForChip } from '../../services/instrument/instrument-filter';
	import { instrumentIdLabel } from '../../utils/instrument-id';
	import { editorStateStore } from '../../stores/editor-state.svelte';
	import { projectStore } from '../../stores/project.svelte';
	import { ITEM_COMPACT_ROW_HEIGHT } from '../../config/item-grid';
	import { itemGridIdTextClass, itemGridNameTextClass } from '../../utils/item-grid-cell';

	let { chipType = '' }: { chipType?: string } = $props();

	const instruments = $derived(filterInstrumentsForChip(projectStore.bankInstruments, chipType));
	const selectedId = $derived(editorStateStore.getCurrentInstrument(chipType));

	function selectInstrument(instrumentId: string): void {
		editorStateStore.setCurrentInstrumentForChip(chipType, instrumentId);
	}
</script>

{#if projectStore.hasSongBanks}
	<div
		class="shrink-0 border-b border-[var(--color-app-border)] px-2 py-1 text-[0.65rem] font-semibold text-[var(--color-app-text-primary)]">
		AY {projectStore.activeSongIndex + 1}
	</div>
{/if}
<div class="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
	{#each instruments as instrument (instrument.id)}
		{@const isSelected = selectedId === instrument.id}
		<button
			type="button"
			class={[
				'flex w-full min-w-0 cursor-pointer items-center gap-1.5 px-2 py-0.5 text-left',
				isSelected
					? 'bg-[var(--color-app-primary)]'
					: 'bg-transparent hover:bg-[var(--color-app-surface-hover)]'
			]}
			style:min-height="{ITEM_COMPACT_ROW_HEIGHT}px"
			onclick={() => selectInstrument(instrument.id)}>
			<span
				class="h-2 w-2 shrink-0 rounded-full"
				style:background={instrument.color ?? 'transparent'}
				aria-hidden="true"></span>
			<span
				class="w-5 shrink-0 font-mono text-[0.65rem] font-semibold {itemGridIdTextClass(
					isSelected,
					true
				)}">
				{instrumentIdLabel(instrument.id, projectStore.pt3Mode)}
			</span>
			<span
				class="min-w-0 truncate text-[0.65rem] {itemGridNameTextClass(isSelected, true)}">
				{instrument.name}
			</span>
		</button>
	{/each}
</div>
