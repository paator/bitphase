<script lang="ts">
	import type { Snippet } from 'svelte';
	import IconCarbonMenu from '~icons/carbon/menu';
	import IconCarbonPauseFilled from '~icons/carbon/pause-filled';
	import IconCarbonPlay from '~icons/carbon/play';
	import IconCarbonPlayFilledAlt from '~icons/carbon/play-filled-alt';
	import IconCarbonRedo from '~icons/carbon/redo';
	import IconCarbonRepeat from '~icons/carbon/repeat';
	import IconCarbonSkipBackFilled from '~icons/carbon/skip-back-filled';
	import IconCarbonUndo from '~icons/carbon/undo';
	import IconCarbonVolumeMute from '~icons/carbon/volume-mute';
	import IconCarbonVolumeUp from '~icons/carbon/volume-up';
	import { ACTION_REDO, ACTION_UNDO } from '../../config/keybindings';
	import type { SongSession } from '../../services/song-session/song-session.svelte';
	import { playbackStore } from '../../stores/playback.svelte';
	import { projectStore } from '../../stores/project.svelte';
	import { settingsStore } from '../../stores/settings.svelte';
	import { undoRedoStore } from '../../stores/undo-redo.svelte';
	import PhoneIconButton from './PhoneIconButton.svelte';

	let {
		session,
		showsMenu = $bindable(),
		onaction,
		children
	}: {
		session: SongSession;
		showsMenu: boolean;
		onaction: (action: string) => void;
		children: Snippet;
	} = $props();

	let showsVolume = $state(false);
	let volumeControl: HTMLDivElement;

	$effect(() => {
		if (!showsVolume) return;
		const outside = (event: PointerEvent) => {
			if (!volumeControl.contains(event.target as Node)) showsVolume = false;
		};
		const escape = (event: KeyboardEvent) => {
			if (event.key === 'Escape') showsVolume = false;
		};
		window.addEventListener('pointerdown', outside, true);
		window.addEventListener('keydown', escape);
		return () => {
			window.removeEventListener('pointerdown', outside, true);
			window.removeEventListener('keydown', escape);
		};
	});

	const hasSong = $derived(projectStore.songs.length > 0);
	const muted = $derived(settingsStore.volume === 0);

	function changeHistory(action: string): void {
		if (session.playing) session.pause();
		onaction(action);
	}
</script>

<header
	class="relative flex h-11 shrink-0 items-center border-b border-[var(--color-app-border)] bg-[var(--color-app-surface-hover)] px-1">
	<PhoneIconButton
		label="Menu"
		icon={IconCarbonMenu}
		pressed={showsMenu}
		onclick={() => (showsMenu = !showsMenu)} />
	<PhoneIconButton
		label="Undo"
		icon={IconCarbonUndo}
		disabled={!undoRedoStore.canUndo}
		onclick={() => changeHistory(ACTION_UNDO)} />
	<PhoneIconButton
		label="Redo"
		icon={IconCarbonRedo}
		disabled={!undoRedoStore.canRedo}
		onclick={() => changeHistory(ACTION_REDO)} />
	<div class="mx-auto flex min-w-0">
		<PhoneIconButton
			label="Play pattern (loop)"
			icon={IconCarbonRepeat}
			disabled={!hasSong}
			onclick={() => onaction('playPattern')} />
		<PhoneIconButton
			label="Play from beginning"
			icon={IconCarbonSkipBackFilled}
			disabled={!hasSong}
			onclick={() => onaction('playFromBeginning')} />
		<PhoneIconButton
			label={playbackStore.isPlaying ? 'Pause' : 'Play'}
			icon={playbackStore.isPlaying ? IconCarbonPauseFilled : IconCarbonPlayFilledAlt}
			disabled={!hasSong}
			onclick={() => onaction('togglePlayback')} />
		<PhoneIconButton
			label="Play from cursor position"
			icon={IconCarbonPlay}
			disabled={!hasSong}
			onclick={() => onaction('playFromCursor')} />
	</div>
	<div bind:this={volumeControl} class="flex w-11 min-w-0 [&>button]:flex-1">
		<PhoneIconButton
			label={muted ? 'Volume, muted' : 'Volume'}
			icon={muted ? IconCarbonVolumeMute : IconCarbonVolumeUp}
			caption={muted ? 'Muted' : undefined}
			pressed={showsVolume}
			onclick={() => (showsVolume = !showsVolume)} />
		{#if showsVolume}
			<div
				class="absolute top-full right-1 z-50 w-72 max-w-[calc(100%-0.5rem)] border border-[var(--color-app-border)] bg-[var(--color-app-surface)] shadow-lg">
				<label class="flex items-center gap-2 px-3">
					<span class="shrink-0">Volume</span>
					<input
						type="range"
						aria-label="Volume"
						class="h-10 min-w-0 flex-1 cursor-pointer"
						min={0}
						max={100}
						value={settingsStore.volume}
						oninput={(event) =>
							settingsStore.set('volume', event.currentTarget.valueAsNumber)} />
					<span
						class={[
							'w-9 shrink-0 text-right',
							settingsStore.volume === 0 && 'text-[var(--color-pattern-note-off)]'
						]}>
						{settingsStore.volume === 0 ? 'Muted' : settingsStore.volume}
					</span>
				</label>
			</div>
		{/if}
	</div>
	{@render children()}
</header>
