<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Knob } from '../../components/Knob';
	import OPLLEnvelopeGraph from './OPLLEnvelopeGraph.svelte';
	import type { OpllOperator } from './patch';
	import { opllMultiplierLabel } from './voice-shape';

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
		formatValue,
		onChange,
		children
	}: {
		title: string;
		subtitle: string;
		color: string;
		operator: OpllOperator;
		formatValue: (value: number) => string;
		onChange: (change: Partial<OpllOperator>) => void;
		/** Knobs that only this operator has */
		children?: Snippet;
	} = $props();
</script>

<section
	class="flex min-w-0 flex-col gap-2 rounded border border-t-2 border-[var(--color-app-border)] bg-[var(--color-app-surface)] p-2"
	style:border-top-color={color}
	aria-label={title}>
	<header class="flex phone:flex-wrap items-start justify-between gap-2">
		<div class="min-w-0">
			<h3 class="text-xs font-semibold text-[var(--color-app-text-primary)]">{title}</h3>
			<p class="text-[10px] text-[var(--color-app-text-muted)]">{subtitle}</p>
		</div>
		<div class="flex shrink-0 gap-1">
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
		</div>
	</header>

	<OPLLEnvelopeGraph {operator} {color} {onChange} label="{title} envelope" />

	<div class="grid grid-cols-4">
		<Knob
			label="Attack"
			title="Attack rate. 15 is the fastest and 0 never sounds."
			value={operator.ar}
			max={15}
			display={formatValue(operator.ar)}
			{color}
			onChange={(ar) => onChange({ ar })} />
		<Knob
			label="Decay"
			title="Decay rate. 15 is the fastest and 0 stays at the peak."
			value={operator.dr}
			max={15}
			display={formatValue(operator.dr)}
			{color}
			onChange={(dr) => onChange({ dr })} />
		<Knob
			label="Sustain"
			title="Sustain level. 0 is the loudest and each step is 3 dB quieter."
			value={operator.sl}
			max={15}
			inverted
			display={formatValue(operator.sl)}
			{color}
			onChange={(sl) => onChange({ sl })} />
		<Knob
			label="Release"
			title="Release rate. 15 is the fastest."
			value={operator.rr}
			max={15}
			display={formatValue(operator.rr)}
			{color}
			onChange={(rr) => onChange({ rr })} />
		<Knob
			label="Multi"
			title="Pitch of this operator as a multiple of the note"
			value={operator.mult}
			max={15}
			display={opllMultiplierLabel(operator.mult)}
			{color}
			onChange={(mult) => onChange({ mult })} />
		<Knob
			label="Scale"
			title="Makes higher notes quieter, in dB per octave"
			value={operator.ksl}
			max={3}
			display="{KEY_SCALE_DB[operator.ksl]} dB"
			{color}
			onChange={(ksl) => onChange({ ksl })} />
		{@render children?.()}
	</div>

	<div class="mt-auto grid grid-cols-2 gap-1">
		{#each FLAGS as flag (flag.key)}
			{@const active = operator[flag.key]}
			<button
				type="button"
				title={flag.title}
				aria-pressed={active}
				class="flex cursor-pointer items-center gap-1.5 phone:gap-1 rounded border border-[var(--color-app-border)] px-2 phone:px-1 py-1 text-[10px] pointer-coarse:min-h-9 hover:bg-[var(--color-app-surface-hover)] {active
					? 'bg-[var(--color-app-surface-hover)] text-[var(--color-app-text-primary)]'
					: 'text-[var(--color-app-text-muted)]'}"
				onclick={() => onChange({ [flag.key]: !active })}>
				<span
					class="h-1.5 w-1.5 shrink-0 rounded-full"
					style:background={active ? color : 'var(--color-app-surface-active)'}></span>
				{flag.label}
			</button>
		{/each}
	</div>
</section>
