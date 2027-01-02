<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Knob } from '../../components/Knob';
	import type { FmEnvelope, FmEnvelopeRates } from './envelope-shape';
	import FmEnvelopeGraph from './FmEnvelopeGraph.svelte';

	let {
		title,
		subtitle,
		color,
		envelope,
		rateMax,
		fade,
		asHex,
		onEnvelopeChange,
		header,
		knobs,
		footer
	}: {
		title: string;
		subtitle: string;
		color: string;
		envelope: FmEnvelope;
		rateMax: FmEnvelopeRates;
		fade: number | null;
		asHex: boolean;
		onEnvelopeChange: (change: Partial<FmEnvelope>) => void;
		header?: Snippet;
		knobs: Snippet;
		footer?: Snippet;
	} = $props();
</script>

<section
	class="@container min-w-0 rounded border border-t-2 border-[var(--color-app-border)] bg-[var(--color-app-surface)]"
	style:border-top-color={color}
	aria-label={title}>
	<div
		class="flex h-full flex-col gap-2 p-2 @min-[24rem]:grid @min-[24rem]:grid-cols-[8rem_minmax(0,1fr)] @min-[24rem]:py-1">
		<div class="flex min-w-0 flex-col gap-2">
			<header class="phone:flex-wrap flex items-start justify-between gap-2">
				<div class="min-w-0">
					<h3 class="text-xs font-semibold text-[var(--color-app-text-primary)]">
						{title}
					</h3>
					<p class="text-[10px] text-[var(--color-app-text-muted)]">
						{subtitle}
					</p>
				</div>
				<div class="flex shrink-0 gap-1">
					{@render header?.()}
				</div>
			</header>

			<FmEnvelopeGraph
				{envelope}
				{rateMax}
				{fade}
				{color}
				onChange={onEnvelopeChange}
				label="{title} envelope" />
		</div>

		<div
			class="grid grid-cols-3 @min-[11rem]:grid-cols-4 @min-[24rem]:grid-cols-[1fr_1fr_1.3fr_1fr_1fr_1fr]">
			<Knob
				label="Attack"
				title="Attack rate. {rateMax.ar} is the fastest and 0 never sounds."
				value={envelope.ar}
				max={rateMax.ar}
				{asHex}
				{color}
				onChange={(ar) => onEnvelopeChange({ ar })} />
			<Knob
				label="Decay"
				title="Decay rate. {rateMax.dr} is the fastest and 0 stays at the peak."
				value={envelope.dr}
				max={rateMax.dr}
				{asHex}
				{color}
				onChange={(dr) => onEnvelopeChange({ dr })} />
			<Knob
				label="Sustain"
				title="Sustain level. 0 is the loudest and each step is 3 dB quieter."
				value={envelope.sl}
				max={15}
				inverted
				{asHex}
				{color}
				onChange={(sl) => onEnvelopeChange({ sl })} />
			<Knob
				label="Release"
				title="Release rate. {rateMax.rr} is the fastest."
				value={envelope.rr}
				max={rateMax.rr}
				{asHex}
				{color}
				onChange={(rr) => onEnvelopeChange({ rr })} />
			{@render knobs()}
		</div>

		{#if footer}
			<div class="mt-auto grid grid-cols-2 gap-1">
				{@render footer()}
			</div>
		{/if}
	</div>
</section>
