<script lang="ts">
	import { wavePath } from './waveform';

	const WAVE_WIDTH = 460;
	const WAVE_HEIGHT = 56;

	let { wave }: { wave: readonly number[] } = $props();

	const path = $derived(wavePath(wave, WAVE_WIDTH, WAVE_HEIGHT));
</script>

<svg
	viewBox="0 -4 {WAVE_WIDTH} {WAVE_HEIGHT + 8}"
	preserveAspectRatio="none"
	class="block h-16 w-full rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)]"
	role="img"
	aria-label="Waveform at the start of the note">
	<title>Waveform at the start of the note</title>
	<line
		x1="0"
		x2={WAVE_WIDTH}
		y1={WAVE_HEIGHT / 2}
		y2={WAVE_HEIGHT / 2}
		stroke="var(--color-app-border)"
		vector-effect="non-scaling-stroke" />
	<path
		d={path}
		fill="none"
		stroke="var(--color-pattern-envelope)"
		stroke-width="1.5"
		vector-effect="non-scaling-stroke" />
</svg>
