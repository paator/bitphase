<script lang="ts">
	import {
		getProjectChips,
		resolveInstrumentPreviewChip
	} from '../../services/instrument/instrument-filter';
	import { InstrumentsView } from '../Instruments';
	import PhoneSound from './PhoneSound.svelte';
	import type { PhoneScreenProps } from './types';

	let { session }: PhoneScreenProps = $props();

	let selectedChipType = $state('');

	const activeChip = $derived(
		session.chipProcessors[session.activeSongIndex]?.slots[0]?.processor.chip
	);
	const previewChip = $derived(
		resolveInstrumentPreviewChip(
			getProjectChips(session.chipProcessors),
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
