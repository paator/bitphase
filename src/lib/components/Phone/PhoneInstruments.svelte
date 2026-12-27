<script lang="ts">
	import { resolveInstrumentPreviewChip } from '../../services/instrument/instrument-filter';
	import { InstrumentsView } from '../Instruments';
	import PhoneSound from './PhoneSound.svelte';
	import type { PhoneScreenProps } from './types';

	let { session }: PhoneScreenProps = $props();

	let selectedChipType = $state('');

	const activeChip = $derived(session.chipProcessors[session.activeSongIndex]?.chip);
	const previewChip = $derived(
		resolveInstrumentPreviewChip(
			session.chipProcessors.map((processor) => processor.chip),
			selectedChipType,
			activeChip
		)
	);
</script>

<PhoneSound {session} chip={previewChip}>
	{#snippet children(extraActions)}
		<InstrumentsView
			isExpanded
			canExpand={false}
			{extraActions}
			bind:selectedChipType
			chipProcessors={session.chipProcessors}
			activeEditorIndex={session.activeSongIndex}
			onSelectSong={(index) => (session.activeSongIndex = index)}
			syncChipType={activeChip?.type} />
	{/snippet}
</PhoneSound>
