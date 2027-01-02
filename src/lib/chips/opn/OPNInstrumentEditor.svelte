<script lang="ts">
	import type { Instrument } from '../../models/song';
	import IconCarbonBrightnessContrast from '~icons/carbon/brightness-contrast';
	import IconCarbonChartMultitype from '~icons/carbon/chart-multitype';
	import IconCarbonFlow from '~icons/carbon/flow';
	import IconCarbonMusic from '~icons/carbon/music';
	import IconCarbonRenew from '~icons/carbon/renew';
	import IconCarbonRepeat from '~icons/carbon/repeat';
	import IconCarbonSettingsAdjust from '~icons/carbon/settings-adjust';
	import IconCarbonVolumeUp from '~icons/carbon/volume-up';
	import IconCarbonWaveform from '~icons/carbon/waveform';
	import InstrumentEditorIdentity from '../../components/Instruments/InstrumentEditorIdentity.svelte';
	import InstrumentMacrosEditor from '../../components/Instruments/InstrumentMacrosEditor.svelte';
	import { Knob } from '../../components/Knob';
	import { PillTabs, type PillTab } from '../../components/PillTabs';
	import FmWaveform from '../ymfm/FmWaveform.svelte';
	import { FM_WAVE_SAMPLES } from '../ymfm/waveform';
	import { OPN_ALGORITHM_NUMBERS } from './algorithm';
	import { OPN_INSTRUMENT_SPEC, readOpnInstrument } from './instrument-spec';
	import { OPN_MACRO_TABS } from './macros';
	import OPNAlgorithmDiagram from './OPNAlgorithmDiagram.svelte';
	import OPNOperatorPanel from './OPNOperatorPanel.svelte';
	import { isOpnCarrier, type OpnInstrument } from './patch';
	import { editOpnOperator } from './voice-edit';
	import { OPN_MODULATOR_COLOR } from './voice-labels';
	import { opnWaveform } from './voice-shape';

	const TABS: PillTab[] = [
		{ id: 'voice', label: 'Voice', icon: IconCarbonSettingsAdjust },
		{ id: 'macros', label: 'Macros', icon: IconCarbonChartMultitype }
	];
	const MACRO_TABS: PillTab[] = OPN_MACRO_TABS.map(({ id, label }) => ({ id, label }));
	const GENERAL_TAB = OPN_MACRO_TABS[0]!;
	const MACRO_ICONS = {
		volume: IconCarbonVolumeUp,
		toneAdd: IconCarbonMusic,
		toneAccumulation: IconCarbonRenew,
		brightness: IconCarbonBrightnessContrast,
		algorithm: IconCarbonFlow,
		feedback: IconCarbonWaveform,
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
	let activeMacroTab = $state(GENERAL_TAB.id);

	const voice = $derived(readOpnInstrument(instrument));
	const macroTab = $derived(
		OPN_MACRO_TABS.find(({ id }) => id === activeMacroTab) ?? GENERAL_TAB
	);

	function commit(next: OpnInstrument): void {
		onInstrumentChange(OPN_INSTRUMENT_SPEC.write(instrument, next));
	}

	function commitMacrosOfTab(next: Instrument): void {
		onInstrumentChange({ ...next, macros: { ...instrument.macros, ...next.macros } });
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
			fields={macroTab.fields}
			showFieldLabels={macroTab !== GENERAL_TAB}
			{asHex}
			{isExpanded}
			icons={MACRO_ICONS}
			onInstrumentChange={commitMacrosOfTab} />
	{:else}
		<div class="mx-2 mt-3 flex max-w-xl flex-col gap-2 pb-2">
			<div class="flex items-center gap-3">
				<div
					class="grid min-w-0 flex-1 grid-cols-4 gap-1"
					role="group"
					aria-label="Algorithm">
					{#each OPN_ALGORITHM_NUMBERS as algorithm (algorithm)}
						<button
							type="button"
							title="Algorithm {algorithm}"
							aria-label="Algorithm {algorithm}"
							aria-pressed={voice.algorithm === algorithm}
							class="h-14 cursor-pointer rounded border p-1 hover:bg-[var(--color-app-surface-hover)] {voice.algorithm ===
							algorithm
								? 'border-[var(--color-app-primary)] bg-[var(--color-app-surface-hover)]'
								: 'border-[var(--color-app-border)] opacity-60'}"
							onclick={() => commit({ ...voice, algorithm })}>
							<OPNAlgorithmDiagram {algorithm} />
						</button>
					{/each}
				</div>
				<Knob
					label="Feedback"
					title="Feeds operator 1 back into itself, up to a noisy edge"
					value={voice.feedback}
					max={7}
					{asHex}
					color={OPN_MODULATOR_COLOR}
					onChange={(feedback) => commit({ ...voice, feedback })} />
			</div>

			<FmWaveform wave={opnWaveform(voice, FM_WAVE_SAMPLES)} />

			<div class="grid grid-cols-2 gap-2">
				{#each voice.operators as operator, index (index)}
					<OPNOperatorPanel
						number={index + 1}
						isCarrier={isOpnCarrier(voice.algorithm, index)}
						{operator}
						{asHex}
						onChange={(change) => commit(editOpnOperator(voice, index, change))} />
				{/each}
			</div>
		</div>
	{/if}
</div>
