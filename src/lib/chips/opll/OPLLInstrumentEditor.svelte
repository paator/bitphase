<script lang="ts">
	import type { Instrument } from '../../models/song';
	import IconCarbonArrowRight from '~icons/carbon/arrow-right';
	import IconCarbonArrowsVertical from '~icons/carbon/arrows-vertical';
	import IconCarbonBrightnessContrast from '~icons/carbon/brightness-contrast';
	import IconCarbonChartMultitype from '~icons/carbon/chart-multitype';
	import IconCarbonMusic from '~icons/carbon/music';
	import IconCarbonSettingsAdjust from '~icons/carbon/settings-adjust';
	import IconCarbonRenew from '~icons/carbon/renew';
	import IconCarbonRepeat from '~icons/carbon/repeat';
	import IconCarbonTime from '~icons/carbon/time';
	import IconCarbonVolumeUp from '~icons/carbon/volume-up';
	import IconCarbonWaveform from '~icons/carbon/waveform';
	import InstrumentEditorIdentity from '../../components/Instruments/InstrumentEditorIdentity.svelte';
	import InstrumentMacrosEditor from '../../components/Instruments/InstrumentMacrosEditor.svelte';
	import { Knob } from '../../components/Knob';
	import { NativeSelect } from '../../components/NativeSelect';
	import { PillTabs, type PillTab } from '../../components/PillTabs';
	import { projectStore } from '../../stores/project.svelte';
	import OPLLOperatorPanel from './OPLLOperatorPanel.svelte';
	import { readOpllInstrument } from './instrument-spec';
	import { OPLL_MACRO_TABS } from './macros';
	import {
		OPLL_CUSTOM_PATCH,
		OPLL_DRUMS_PATCH,
		OPLL_MODULATOR_LEVEL_MAX,
		OPLL_ROM_PATCHES,
		type OpllInstrument
	} from './patch';
	import { isOpllDrumMode } from './schema';
	import { editOpllOperator, editOpllVoice, selectOpllPatch, shownOpllVoice } from './voice-edit';
	import { opllWaveform, wavePath } from './voice-shape';

	const MODULATOR_COLOR = 'var(--color-pattern-effect)';
	const CARRIER_COLOR = 'var(--color-pattern-note)';
	const WAVE_WIDTH = 460;
	const WAVE_HEIGHT = 56;
	const WAVE_SAMPLES = 460;
	const LEVEL_STEP_DB = 0.75;

	const TABS: PillTab[] = [
		{ id: 'voice', label: 'Voice', icon: IconCarbonSettingsAdjust },
		{ id: 'macros', label: 'Macros', icon: IconCarbonChartMultitype }
	];
	const MACRO_TABS: PillTab[] = [
		{ id: 'general', label: 'General' },
		{ id: 'modulator', label: 'Modulator' },
		{ id: 'carrier', label: 'Carrier' }
	];
	const PATCH_OPTIONS = [
		{ value: String(OPLL_CUSTOM_PATCH), label: 'Custom' },
		...OPLL_ROM_PATCHES.map((patch, index) => ({
			value: String(index + 1),
			label: `${index + 1} ${patch.name}`
		})),
		{ value: String(OPLL_DRUMS_PATCH), label: 'Drums' }
	];
	const DRUM_NOTES = [
		{ notes: 'C', drum: 'Bass drum' },
		{ notes: 'C#', drum: 'Snare' },
		{ notes: 'D', drum: 'Tom' },
		{ notes: 'D#', drum: 'Cymbal' },
		{ notes: 'E to B', drum: 'Hi-hat' }
	];
	const MACRO_ICONS = {
		volume: IconCarbonVolumeUp,
		toneAdd: IconCarbonMusic,
		toneAccumulation: IconCarbonRenew,
		patch: IconCarbonSettingsAdjust,
		brightness: IconCarbonBrightnessContrast,
		feedback: IconCarbonWaveform,
		sustain: IconCarbonTime,
		retrigger: IconCarbonRepeat
	};

	let {
		instrument,
		asHex = false,
		isExpanded = false,
		onInstrumentChange
	}: {
		instrument: Instrument;
		asHex: boolean;
		isExpanded: boolean;
		onInstrumentChange: (instrument: Instrument) => void;
	} = $props();

	let activeTab = $state('voice');
	let activeMacroTab = $state<keyof typeof OPLL_MACRO_TABS>('general');

	const opll = $derived(readOpllInstrument(instrument));
	const voice = $derived(shownOpllVoice(opll));
	const isCustom = $derived(opll.patch === OPLL_CUSTOM_PATCH);
	const isDrums = $derived(opll.patch === OPLL_DRUMS_PATCH);
	const waveform = $derived(wavePath(opllWaveform(voice, WAVE_SAMPLES), WAVE_WIDTH, WAVE_HEIGHT));
	const hasDrums = $derived(
		projectStore.songs.some((song) => song.chipType === 'opll' && isOpllDrumMode(song))
	);

	function commit(next: OpllInstrument): void {
		onInstrumentChange({ ...instrument, opll: next } as Instrument);
	}

	function commitMacrosOfTab(next: Instrument): void {
		onInstrumentChange({ ...next, macros: { ...instrument.macros, ...next.macros } });
	}

	function stepPatch(step: number): void {
		const count = PATCH_OPTIONS.length;
		commit(selectOpllPatch(opll, (opll.patch + step + count) % count));
	}

	function formatValue(value: number): string {
		return asHex ? value.toString(16).toUpperCase() : String(value);
	}
</script>

<div
	class="w-full max-w-full min-w-0 overflow-x-auto outline-none focus:outline-none"
	tabindex="-1">
	<InstrumentEditorIdentity {instrument} {onInstrumentChange} />

	<PillTabs class="mt-3 ml-2 shrink-0" bind:activeTabId={activeTab} tabs={TABS} />

	{#if activeTab === 'macros'}
		<PillTabs
			class="mt-2 ml-2 shrink-0"
			size="sm"
			bind:activeTabId={activeMacroTab}
			tabs={MACRO_TABS} />
		<InstrumentMacrosEditor
			{instrument}
			fields={OPLL_MACRO_TABS[activeMacroTab]}
			showFieldLabels={activeMacroTab !== 'general'}
			{asHex}
			{isExpanded}
			icons={MACRO_ICONS}
			onInstrumentChange={commitMacrosOfTab} />
	{:else}
		<div class="mx-2 mt-3 flex max-w-xl flex-col gap-2 pb-2">
			<div class="flex flex-wrap items-center gap-x-4 gap-y-2">
				<div class="flex items-center gap-1">
					<label
						for="opll-patch"
						class="mr-1 text-xs text-[var(--color-app-text-secondary)]">Patch</label>
					<button
						type="button"
						aria-label="Previous patch"
						title="Previous patch"
						class="cursor-pointer rounded border border-[var(--color-app-border)] px-2 py-1 text-xs pointer-coarse:h-9 pointer-coarse:w-9 text-[var(--color-app-text-secondary)] hover:bg-[var(--color-app-surface-hover)]"
						onclick={() => stepPatch(-1)}>‹</button>
					<NativeSelect
						id="opll-patch"
						class="w-40"
						options={PATCH_OPTIONS}
						bind:value={
							() => String(opll.patch),
							(patch) => commit(selectOpllPatch(opll, Number(patch)))
						} />
					<button
						type="button"
						aria-label="Next patch"
						title="Next patch"
						class="cursor-pointer rounded border border-[var(--color-app-border)] px-2 py-1 text-xs pointer-coarse:h-9 pointer-coarse:w-9 text-[var(--color-app-text-secondary)] hover:bg-[var(--color-app-surface-hover)]"
						onclick={() => stepPatch(1)}>›</button>
				</div>
				{#if !isDrums}
					<label
						class="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--color-app-text-secondary)]"
						title="Lets notes ring for over a second after key off">
						<input
							type="checkbox"
							class="cursor-pointer"
							checked={opll.sustain}
							onchange={(event) =>
								commit({ ...opll, sustain: event.currentTarget.checked })} />
						Long release
					</label>
				{/if}
				{#if hasDrums || isDrums}
					<label
						class="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--color-app-text-secondary)]"
						title="Tunes a drum to its note. When off, drums keep the pitch from the YM2413 manual.">
						<input
							type="checkbox"
							class="cursor-pointer"
							checked={opll.drumPitch === 'note'}
							onchange={(event) =>
								commit({
									...opll,
									drumPitch: event.currentTarget.checked ? 'note' : 'fixed'
								})} />
						Drums follow the note
					</label>
				{/if}
			</div>

			{#if isDrums}
				<dl
					class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] p-3 text-xs">
					{#each DRUM_NOTES as { notes, drum } (drum)}
						<dt class="font-mono text-[var(--color-pattern-note)]">{notes}</dt>
						<dd class="text-[var(--color-app-text-primary)]">{drum}</dd>
					{/each}
				</dl>
				<p class="text-[11px] text-[var(--color-app-text-muted)]">
					Play it on FM 7-9. The note picks the drum, in any octave, and drums take over
					those channels until another instrument plays a note there. In a song with drum
					channels, each of them plays its own drum instead.
				</p>
			{:else}
				<svg
					viewBox="0 -4 {WAVE_WIDTH} {WAVE_HEIGHT + 8}"
					preserveAspectRatio="none"
					class="block h-16 w-full rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)]"
					role="img"
					aria-label="Waveform at the sustain level">
					<title>Waveform at the sustain level</title>
					<line
						x1="0"
						x2={WAVE_WIDTH}
						y1={WAVE_HEIGHT / 2}
						y2={WAVE_HEIGHT / 2}
						stroke="var(--color-app-border)"
						vector-effect="non-scaling-stroke" />
					<path
						d={waveform}
						fill="none"
						stroke="var(--color-pattern-envelope)"
						stroke-width="1.5"
						vector-effect="non-scaling-stroke" />
				</svg>

				<div class="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-stretch gap-1">
					<OPLLOperatorPanel
						title="Modulator"
						subtitle="Shapes the tone"
						color={MODULATOR_COLOR}
						operator={voice.modulator}
						{formatValue}
						onChange={(change) => commit(editOpllOperator(opll, 'modulator', change))}>
						<Knob
							label="Level"
							title="Modulation depth. Louder is brighter. Register value {formatValue(
								voice.level
							)}, 0 is the loudest."
							value={voice.level}
							max={OPLL_MODULATOR_LEVEL_MAX}
							inverted
							display="{voice.level === 0 ? '' : '-'}{Math.round(
								voice.level * LEVEL_STEP_DB
							)} dB"
							color={MODULATOR_COLOR}
							onChange={(level) => commit(editOpllVoice(opll, { level }))} />
						<Knob
							label="Feedback"
							title="Feeds the modulator back into itself, up to a noisy edge"
							value={voice.feedback}
							max={7}
							color={MODULATOR_COLOR}
							onChange={(feedback) => commit(editOpllVoice(opll, { feedback }))} />
					</OPLLOperatorPanel>
					<div
						class="flex items-center text-[var(--color-app-text-muted)]"
						aria-hidden="true">
						<IconCarbonArrowRight class="h-4 w-4" />
					</div>
					<OPLLOperatorPanel
						title="Carrier"
						subtitle="What you hear"
						color={CARRIER_COLOR}
						operator={voice.carrier}
						{formatValue}
						onChange={(change) => commit(editOpllOperator(opll, 'carrier', change))} />
				</div>

				<p class="text-[11px] text-[var(--color-app-text-muted)]">
					{#if isCustom}
						The chip holds one custom voice at a time. When two custom instruments play
						together, both sound like the one that started last.
					{:else}
						Built-in patches can play together freely. Changing a control turns this one
						into a custom voice.
					{/if}
				</p>
			{/if}
		</div>
	{/if}
</div>
