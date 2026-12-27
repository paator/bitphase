<script lang="ts">
	import type { ChipProcessor } from '../../chips/base/processor';
	import type { Chip } from '../../chips/types';
	import { filterInstrumentsForChip } from '../../services/instrument/instrument-filter';
	import { editorStateStore } from '../../stores/editor-state.svelte';
	import { projectStore } from '../../stores/project.svelte';

	let {
		chip,
		chipProcessors,
		songIndex,
		channelIndex = 0,
		tuningTableVersion = 0
	}: {
		chip: Chip;
		chipProcessors: ChipProcessor[];
		songIndex: number;
		channelIndex?: number;
		tuningTableVersion?: number;
	} = $props();

	const rowRequest = $derived(chip.loadPreviewRow?.() ?? null);
	const channelLabels = $derived.by(() => {
		if (chip.type !== chipProcessors[songIndex]?.chip.type) return undefined;
		const labels = projectStore.songs[songIndex]?.getEffectiveChannelLabels();
		return labels && labels.length > 0 ? labels : undefined;
	});
	const previewChannelIndex = $derived.by(() => {
		if (!channelLabels || channelIndex < 0) return 0;
		return Math.min(channelIndex, channelLabels.length - 1);
	});
	const instrumentId = $derived.by(() => {
		const instruments = filterInstrumentsForChip(projectStore.bankInstruments, chip.type);
		const selectedId = editorStateStore.getCurrentInstrument(chip.type);
		if (selectedId && instruments.some((instrument) => instrument.id === selectedId)) {
			return selectedId;
		}
		return instruments[0]?.id ?? '';
	});
	const tuningTable = $derived.by(() => {
		void tuningTableVersion;
		const index = chipProcessors.findIndex((processor) => processor.chip.type === chip.type);
		return projectStore.songs[index >= 0 ? index : songIndex]?.tuningTable ?? [];
	});
</script>

{#if rowRequest}
	{#key chip.type}
		{#await rowRequest then module}
			{@const PreviewRow = module.default}
			<div class="flex flex-col gap-2 bg-[var(--color-app-surface)] px-2 py-3">
				<PreviewRow
					{chip}
					{instrumentId}
					{tuningTable}
					channelIndex={previewChannelIndex}
					{channelLabels} />
			</div>
		{/await}
	{/key}
{/if}
