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
	import { NativeSelect } from '../../components/NativeSelect';
	import { PillTabs, type PillTab } from '../../components/PillTabs';
	import { projectStore } from '../../stores/project.svelte';
	import FmWaveform from '../ymfm/FmWaveform.svelte';
	import { FM_WAVE_SAMPLES } from '../ymfm/waveform';
	import { OPN_ALGORITHM_NUMBERS } from './algorithm';
	import { OPN_INSTRUMENT_SPEC, readOpnInstrument } from './instrument-spec';
	import { OPN_MACRO_TABS } from './macros';
	import OPNAlgorithmDiagram from './OPNAlgorithmDiagram.svelte';
	import OPNOperatorPanel from './OPNOperatorPanel.svelte';
	import { isOpnCarrier, type OpnInstrument } from './patch';
	import { opnBlockFromOption, opnBlockOption, opnBlockOptions } from './pitch-block';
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
	const blockOptions = $derived(opnBlockOptions(projectStore.setupForChip('opn') ?? {}));
	const isVoiceWide = $derived(isExpanded && activeTab === 'voice');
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
	class="@container w-full max-w-full min-w-0 overflow-x-auto outline-none focus:outline-none"
	tabindex="-1">
	<div
		class={isVoiceWide
			? '@min-[60rem]:grid @min-[60rem]:grid-cols-[17rem_minmax(0,1fr)] @min-[60rem]:grid-rows-[auto_1fr] @min-[60rem]:gap-x-3'
			: ''}>
		<div
			class={isExpanded
				? '@min-[60rem]:flex @min-[60rem]:flex-wrap @min-[60rem]:items-center @min-[60rem]:gap-x-2'
				: ''}>
			<div
				class={isExpanded
					? '@min-[60rem]:order-last @min-[60rem]:min-w-56 @min-[60rem]:flex-1'
					: ''}>
				<InstrumentEditorIdentity {instrument} {onInstrumentChange} />
			</div>
			<PillTabs
				class="mt-3 ml-2 shrink-0 {isExpanded ? '@min-[60rem]:mt-2' : ''}"
				bind:activeTabId={activeTab}
				tabs={TABS} />
		</div>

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
			<div
				class="mx-2 mt-3 flex max-w-xl flex-col gap-2 pb-2 {isVoiceWide
					? '@min-[60rem]:contents'
					: ''}">
				<div
					class="flex flex-col gap-2 {isVoiceWide
						? '@min-[60rem]:mt-2 @min-[60rem]:ml-2'
						: ''}">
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

					<label
						class="flex items-center gap-2 text-xs text-[var(--color-app-text-secondary)]"
						title="The pitch range the chip plays in. A locked block keeps detune and key rate even across notes. Higher notes stay at the highest pitch of the block.">
						<span class="shrink-0">Pitch block</span>
						<NativeSelect
							class="min-w-0 flex-1"
							options={blockOptions}
							bind:value={
								() => opnBlockOption(voice.block),
								(option) => commit({ ...voice, block: opnBlockFromOption(option) })
							} />
					</label>
				</div>

				<div
					class="grid grid-cols-2 gap-2 {isVoiceWide
						? '@min-[60rem]:col-start-2 @min-[60rem]:row-span-2 @min-[60rem]:row-start-1 @min-[60rem]:mt-2 @min-[60rem]:self-start'
						: ''}">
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
</div>
