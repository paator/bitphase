<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Knob } from '../../components/Knob';
	import FmOperatorPanel from '../ymfm/FmOperatorPanel.svelte';
	import FmSwitch from '../ymfm/FmSwitch.svelte';
	import type { OpllOperator } from './patch';
	import { OPLL_RATE_MAX, opllMultiplierLabel } from './voice-shape';

	type OperatorFlag = 'am' | 'vib' | 'sustained' | 'ksr';

	const KEY_SCALE_DB = ['0', '1.5', '3', '6'];
	const FLAGS: { key: OperatorFlag; label: string; title: string }[] = [
		{ key: 'am', label: 'Tremolo', title: 'Volume wobble at 3.7 Hz' },
		{ key: 'vib', label: 'Vibrato', title: 'Pitch wobble at 6.4 Hz' },
		{
			key: 'sustained',
			label: 'Hold',
			title: 'Stay at the sustain level until key off. When off, the sound keeps fading.'
		},
		{ key: 'ksr', label: 'Key rate', title: 'Higher notes run through the envelope faster' }
	];
	const WAVES = [
		{ halfSine: false, label: 'Sine', path: 'M1 8 C5 -2 10 -2 13 8 S21 18 25 8' },
		{ halfSine: true, label: 'Half sine', path: 'M1 12 C4 0 10 0 13 12 H25' }
	];

	let {
		title,
		subtitle,
		color,
		operator,
		asHex,
		onChange,
		children
	}: {
		title: string;
		subtitle: string;
		color: string;
		operator: OpllOperator;
		asHex: boolean;
		onChange: (change: Partial<OpllOperator>) => void;
		children?: Snippet;
	} = $props();

	const fade = $derived(operator.sustained ? null : operator.rr / OPLL_RATE_MAX.rr);
</script>

<FmOperatorPanel
	{title}
	{subtitle}
	{color}
	envelope={operator}
	rateMax={OPLL_RATE_MAX}
	{fade}
	{asHex}
	onEnvelopeChange={onChange}>
	{#snippet header()}
		{#each WAVES as wave (wave.label)}
			{@const active = operator.halfSine === wave.halfSine}
			<button
				type="button"
				title={wave.label}
				aria-label={wave.label}
				aria-pressed={active}
				class="cursor-pointer rounded border px-1 py-0.5 pointer-coarse:py-2 {active
					? 'border-current bg-[var(--color-app-surface-hover)]'
					: 'border-[var(--color-app-border)] text-[var(--color-app-text-muted)] hover:bg-[var(--color-app-surface-hover)]'}"
				style:color={active ? color : undefined}
				onclick={() => onChange({ halfSine: wave.halfSine })}>
				<svg viewBox="0 0 26 16" class="h-3.5 w-6" aria-hidden="true">
					<path d={wave.path} fill="none" stroke="currentColor" stroke-width="1.5" />
				</svg>
			</button>
		{/each}
	{/snippet}
	{#snippet knobs()}
		<Knob
			label="Multi"
			title="Pitch of this operator as a multiple of the note. Now {opllMultiplierLabel(
				operator.mult
			)}."
			value={operator.mult}
			max={15}
			{asHex}
			{color}
			onChange={(mult) => onChange({ mult })} />
		<Knob
			label="Scale"
			title="Makes higher notes quieter. Now {KEY_SCALE_DB[operator.ksl]} dB per octave."
			value={operator.ksl}
			max={3}
			{asHex}
			{color}
			onChange={(ksl) => onChange({ ksl })} />
		{@render children?.()}
	{/snippet}
	{#snippet footer()}
		{#each FLAGS as { key, label, title } (key)}
			<FmSwitch
				{label}
				{title}
				{color}
				active={operator[key]}
				onToggle={() => onChange({ [key]: !operator[key] })} />
		{/each}
	{/snippet}
</FmOperatorPanel>
