<script lang="ts">
	import { setContext, type ComponentProps, type Snippet } from 'svelte';
	import IconCarbonPiano from '~icons/carbon/music';
	import IconCarbonSettingsAdjust from '~icons/carbon/settings-adjust';
	import type {
		PreviewControls,
		RegisterPreviewControls
	} from '../../chips/base/preview-playground.svelte';
	import type { Chip } from '../../chips/types';
	import type { SongSession } from '../../services/song-session/song-session.svelte';
	import type Card from '../Card/Card.svelte';
	import { InstrumentPreview } from '../Instruments';
	import PhoneKeyboard from './PhoneKeyboard.svelte';

	let {
		session,
		chip,
		tableId = null,
		children
	}: {
		session: SongSession;
		chip: Chip | null | undefined;
		/** The table that the keyboard plays the instrument with. */
		tableId?: number | null;
		/** An editor, which gets the buttons that show the keyboard and its sound settings. */
		children: Snippet<[ComponentProps<typeof Card>['actions']]>;
	} = $props();

	let previewControls = $state.raw<PreviewControls | null>(null);
	let showsKeyboard = $state(true);
	let showsPreviewOptions = $state(false);

	const actions = $derived([
		{
			label: 'Sound',
			icon: IconCarbonSettingsAdjust,
			onClick: () => (showsPreviewOptions = !showsPreviewOptions),
			class: showsPreviewOptions ? '!text-[var(--color-app-secondary)]' : ''
		},
		{
			label: 'Piano',
			icon: IconCarbonPiano,
			onClick: () => (showsKeyboard = !showsKeyboard),
			class: showsKeyboard ? '!text-[var(--color-app-secondary)]' : ''
		}
	]);

	setContext<RegisterPreviewControls>('registerPreviewControls', (controls) => {
		previewControls = controls;
	});

	$effect(() => {
		if (tableId !== null) previewControls?.setTable(tableId);
	});

	function pauseSong(): void {
		if (session.playing) session.pause();
	}
</script>

<div class="flex h-full flex-col">
	<div class="min-h-0 flex-1">{@render children(actions)}</div>
	{#if chip}
		<!-- The preview row holds the sound settings of the keyboard, so it stays mounted. -->
		<div
			class="shrink-0 border-t border-[var(--color-app-border)]"
			hidden={!showsPreviewOptions}>
			<InstrumentPreview
				{chip}
				chipProcessors={session.chipProcessors}
				songIndex={session.activeSongIndex} />
		</div>
	{/if}
	{#if showsKeyboard}
		<PhoneKeyboard controls={previewControls} onpress={pauseSong} />
	{/if}
</div>
