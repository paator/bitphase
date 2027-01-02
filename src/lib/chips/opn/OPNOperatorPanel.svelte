<script lang="ts">
	import { Knob } from '../../components/Knob';
	import { NativeSelect } from '../../components/NativeSelect';
	import FmOperatorPanel from '../ymfm/FmOperatorPanel.svelte';
	import FmSwitch from '../ymfm/FmSwitch.svelte';
	import { OPN_DETUNE_MAX, OPN_LEVEL_MAX, type OpnOperator } from './patch';
	import {
		OPN_CARRIER_COLOR,
		OPN_MODULATOR_COLOR,
		OPN_SSG_EG_SHAPES,
		opnLevelLabel,
		opnMultiplierLabel
	} from './voice-labels';
	import { OPN_RATE_MAX, opnOperatorFade } from './voice-shape';

	const SSG_EG_OPTIONS = OPN_SSG_EG_SHAPES.map((label, mode) => ({
		value: String(mode),
		label: mode === 0 ? label : `${mode} ${label}`
	}));

	let {
		number,
		isCarrier,
		operator,
		asHex,
		onChange
	}: {
		number: number;
		isCarrier: boolean;
		operator: OpnOperator;
		asHex: boolean;
		onChange: (change: Partial<OpnOperator>) => void;
	} = $props();

	const color = $derived(isCarrier ? OPN_CARRIER_COLOR : OPN_MODULATOR_COLOR);
	const title = $derived(`Operator ${number}`);
</script>

<div class={operator.enabled ? '' : 'opacity-60'}>
	<FmOperatorPanel
		{title}
		subtitle={isCarrier ? 'Carrier, what you hear' : 'Modulator, shapes the tone'}
		{color}
		envelope={operator}
		rateMax={OPN_RATE_MAX}
		fade={opnOperatorFade(operator)}
		{asHex}
		onEnvelopeChange={onChange}>
		{#snippet header()}
			<FmSwitch
				label="On"
				title="Turns this operator on or off"
				{color}
				active={operator.enabled}
				onToggle={() => onChange({ enabled: !operator.enabled })} />
		{/snippet}
		{#snippet knobs()}
			<Knob
				label="Level"
				title="{isCarrier
					? 'Volume'
					: 'Modulation depth'} of this operator. 0 is the loudest. Now {opnLevelLabel(
					operator.level
				)}."
				value={operator.level}
				max={OPN_LEVEL_MAX}
				inverted
				{asHex}
				{color}
				onChange={(level) => onChange({ level })} />
			<Knob
				label="Decay 2"
				title="Second decay rate, how fast the held note fades after the first. 0 holds it."
				value={operator.sr}
				max={OPN_RATE_MAX.sr}
				{asHex}
				{color}
				onChange={(sr) => onChange({ sr })} />
			<Knob
				label="Multi"
				title="Pitch of this operator as a multiple of the note. Now {opnMultiplierLabel(
					operator.mult
				)}."
				value={operator.mult}
				max={15}
				{asHex}
				{color}
				onChange={(mult) => onChange({ mult })} />
			<Knob
				label="Detune"
				title="Small detune of this operator, for a wider sound"
				value={operator.detune}
				min={-OPN_DETUNE_MAX}
				max={OPN_DETUNE_MAX}
				{color}
				onChange={(detune) => onChange({ detune })} />
			<Knob
				label="Key rate"
				title="Higher notes run through the envelope faster"
				value={operator.keyScale}
				max={3}
				{asHex}
				{color}
				onChange={(keyScale) => onChange({ keyScale })} />
			<label
				class="col-span-full flex flex-col justify-center gap-1 px-1 text-[10px] text-[var(--color-app-text-muted)] @min-[11rem]:col-span-3"
				title="Repeats or inverts the envelope, like the SSG envelope shapes">
				SSG-EG
				<NativeSelect
					class="w-full"
					options={SSG_EG_OPTIONS}
					bind:value={
						() => String(operator.ssgEg), (mode) => onChange({ ssgEg: Number(mode) })
					} />
			</label>
		{/snippet}
	</FmOperatorPanel>
</div>
