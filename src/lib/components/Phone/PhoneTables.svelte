<script lang="ts">
	import { editorStateStore } from '../../stores/editor-state.svelte';
	import TablesView from '../Tables/TablesView.svelte';
	import PhoneSound from './PhoneSound.svelte';
	import type { PhoneScreenProps } from './types';

	let { session }: PhoneScreenProps = $props();
</script>

<PhoneSound
	{session}
	chip={session.chipProcessors[session.activeSongIndex]?.slots[0]?.processor.chip}
	tableId={editorStateStore.currentTable}>
	{#snippet children(extraActions)}
		<TablesView
			isExpanded={false}
			canExpand={false}
			{extraActions}
			activeEditorIndex={session.activeSongIndex}
			onSelectSong={(index) => (session.activeSongIndex = index)} />
	{/snippet}
</PhoneSound>
