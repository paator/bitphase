<script lang="ts">
	import Button from '../Button/Button.svelte';
	import Checkbox from '../Checkbox/Checkbox.svelte';
	import FormField from '../FormField/FormField.svelte';
	import { NativeSelect } from '../NativeSelect';
	import { ModalPanel } from '../ModalPanel';
	import type { Project } from '../../models/project';
	import type { Song } from '../../models/song';
	import { DEFAULT_CHIP_TYPE } from '../../chips/chip-registration';
	import { AY_FORMAT_CHIP_TYPE } from '../../services/file/ay/ay-export-utils';
	import {
		SPECTRUM_BORDER_COLORS,
		TAP_SCREEN_MESSAGE_LIMIT,
		ZX_SCREEN_BYTES,
		defaultTapExportSettings,
		type TapExportSettings,
		type TapPlayerId
	} from '../../services/file/tap/tap-settings';

	let { project, resolve } = $props<{
		project: Project;
		resolve?: (value?: TapExportSettings) => void;
	}>();

	let player = $state<TapPlayerId>(defaultTapExportSettings.player);
	let border = $state(String(defaultTapExportSettings.border));
	let noiseBorder = $state(false);
	let loop = $state(true);
	let screenName = $state('');
	let screenBytes = $state<Uint8Array | null>(null);
	let screenError = $state('');
	let message = $state('');

	const aySongs = $derived(
		project.songs.filter((song: Song) => (song.chipType || DEFAULT_CHIP_TYPE) === AY_FORMAT_CHIP_TYPE)
	);
	const playsAtFifty = $derived(aySongs.every((song: Song) => (song.interruptFrequency ?? 50) === 50));
	const blockReason = $derived(
		player === 'aymax' && aySongs.length !== 1
			? 'AYMax plays one AY chip.'
			: player === 'psg' && aySongs.length > 2
				? 'A PSG tape holds at most two AY chips (Turbosound).'
				: ''
	);

	const playerOptions = [
		{
			value: 'psg',
			label: 'PSG'
		},
		{
			value: 'aymax',
			label: 'AYMax (TAYM)'
		}
	];

	const borderOptions = SPECTRUM_BORDER_COLORS.map((color) => ({
		value: String(color.value),
		label: color.label
	}));

	function chooseScreen(event: Event): void {
		const file = (event.currentTarget as HTMLInputElement).files?.[0];
		if (!file) return;
		void file.arrayBuffer().then((buffer) => {
			if (buffer.byteLength !== ZX_SCREEN_BYTES) {
				screenBytes = null;
				screenName = file.name;
				screenError = `A ZX Spectrum screen is ${ZX_SCREEN_BYTES} bytes. This file is ${buffer.byteLength}.`;
				return;
			}
			screenBytes = new Uint8Array(buffer);
			screenName = file.name;
			screenError = '';
		});
	}

	function clearScreen(): void {
		screenBytes = null;
		screenName = '';
		screenError = '';
	}

	function handleExport(): void {
		if (screenError || blockReason) return;
		resolve?.({
			player,
			border: Number(border),
			noiseBorder: player === 'aymax' && noiseBorder,
			loop,
			screen: screenBytes ? { name: screenName, bytes: screenBytes } : null,
			message: screenBytes ? '' : message
		});
	}
</script>

<ModalPanel title="TAP Builder" width="w-[520px]">
	<p class="mb-4 text-xs text-[var(--color-app-text-muted)]">
			Builds a ZX Spectrum 128K tape. The PSG player can play two AY chips together as Turbosound. AYMax plays one AY chip.
		</p>

		<FormField
			id="tap-player"
			label="Player"
			description={player === 'aymax'
				? 'AYMax plays the TAYM timer stream: SID voice, sync-buzzer, digi-drums, and wavetables. One timer effect can run at a time. One AY chip.'
				: aySongs.length > 1
					? 'Both AY chips play from this tape as Turbosound. Timer effects between frames are not included.'
					: 'The PSG player packs the 50 Hz register dump. A second AY chip plays with it as Turbosound. Timer effects between frames are not included.'}>
			<NativeSelect id="tap-player" bind:value={player} class="w-full" options={playerOptions} />
			{#if blockReason}
				<p class="mt-2 text-xs text-[var(--color-app-text-secondary)]">{blockReason}</p>
			{/if}
		</FormField>

		<FormField id="tap-border" label="Border" description="Spectrum border colour while the tune plays.">
			<NativeSelect
				id="tap-border"
				bind:value={border}
				class="w-full"
				disabled={player === 'aymax' && noiseBorder}
				options={borderOptions} />
		</FormField>

		{#if player === 'aymax'}
			<FormField
				id="tap-noise"
				label="Animated border"
				description="AYMax can draw its noise pattern on the border instead of a solid colour.">
				<Checkbox id="tap-noise" bind:checked={noiseBorder} />
			</FormField>
		{/if}

		<FormField
			id="tap-loop"
			label="Loop"
			description="Restarts at the order-list loop point. Off holds the last frame.">
			<Checkbox id="tap-loop" bind:checked={loop} />
		</FormField>

		<FormField id="tap-screen" label="Loading screen" description="Optional 6912-byte .scr (pixels and attributes).">
			<div class="flex items-center gap-2">
				<label
					class="cursor-pointer rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] px-2 py-1 text-xs text-[var(--color-app-text-secondary)]">
					Choose .scr
					<input class="hidden" type="file" accept=".scr,application/octet-stream" onchange={chooseScreen} />
				</label>
				{#if screenName}
					<span class="min-w-0 flex-1 truncate text-xs text-[var(--color-app-text-muted)]">{screenName}</span>
					<button type="button" class="text-xs text-[var(--color-app-text-secondary)] underline" onclick={clearScreen}>
						Clear
					</button>
				{:else}
					<span class="text-xs text-[var(--color-app-text-muted)]">None</span>
				{/if}
			</div>
			{#if screenError}
				<p class="mt-2 text-xs text-[var(--color-app-text-secondary)]">{screenError}</p>
			{/if}
		</FormField>

		{#if !screenBytes}
			<FormField
				id="tap-message"
				label="Screen message"
				description="Printed by BASIC while the tune plays, using the Spectrum font. 32 characters fit on a line.">
				<textarea
					id="tap-message"
					bind:value={message}
					rows="4"
					maxlength={TAP_SCREEN_MESSAGE_LIMIT}
					class="w-full resize-none rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface)] px-2 py-1 text-xs text-[var(--color-app-text-secondary)] focus:border-[var(--color-app-primary)] focus:outline-none"
				></textarea>
			</FormField>
		{/if}

		{#if !playsAtFifty}
			<p class="text-xs text-[var(--color-app-text-muted)]">
				This song is not 50 Hz. A Spectrum 128 plays the tape at its 50 Hz interrupt, so the tempo will differ.
			</p>
		{/if}

	{#snippet footer()}
		<Button variant="secondary" onclick={() => resolve?.(undefined)}>Cancel</Button>
		<Button variant="primary" disabled={screenError.length > 0 || blockReason.length > 0} onclick={handleExport}>Export</Button>
	{/snippet}
</ModalPanel>
