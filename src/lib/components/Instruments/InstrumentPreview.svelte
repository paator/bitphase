<script lang="ts">
	import type { ChipProcessor } from '../../chips/base/processor';
	import { partLanes } from '../../chips/composite/part-lanes';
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
	const lane = $derived.by(() => {
		const song = projectStore.songs[songIndex];
		const schema = song?.getSchema();
		const slots = chipProcessors[songIndex]?.slots ?? [];
		const slot = slots.findIndex(({ processor }) => processor.chip.type === chip.type);
		return schema && slot >= 0 ? partLanes(schema, song.virtualChannelMap)[slot] : undefined;
	});
	const channelLabels = $derived.by(() => {
		if (!lane) return undefined;
		const labels = projectStore.songs[songIndex]
			.getEffectiveChannelLabels()
			.slice(lane.start, lane.end);
		return labels.length > 0 ? labels : undefined;
	});
	const previewChannelIndex = $derived.by(() => {
		if (!lane || !channelLabels) return 0;
		return Math.max(0, Math.min(channelIndex - lane.start, channelLabels.length - 1));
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
		const setup = projectStore.setupForChip(chip.type) ?? projectStore.songs[songIndex];
		return setup?.tuningTable ?? [];
	});
</script>

{#if rowRequest}
	{#key chip.type}
		{#await rowRequest then module}
			{@const PreviewRow = module.default}
			<div class="@container flex flex-col gap-2 bg-[var(--color-app-surface)] px-2 py-3">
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
