<script lang="ts">
	import {
		envelopeShape,
		rateFromSpan,
		sustainFromY,
		type FmEnvelope,
		type FmEnvelopeRates
	} from './envelope-shape';

	const WIDTH = 220;
	const HEIGHT = 64;
	const PADDING = 6;

	type Corner = 'attack' | 'decay' | 'release';

	let {
		envelope,
		rateMax,
		fade,
		color,
		label,
		onChange
	}: {
		envelope: FmEnvelope;
		rateMax: FmEnvelopeRates;
		fade: number | null;
		color: string;
		label: string;
		onChange: (change: Partial<FmEnvelope>) => void;
	} = $props();

	let svg = $state<SVGSVGElement>();
	let dragged = $state<Corner | null>(null);

	const shape = $derived(envelopeShape(envelope, rateMax, fade, WIDTH, HEIGHT));
	const line = $derived(
		[{ x: 0, y: HEIGHT }, shape.attack, shape.decay, shape.keyOff, shape.release]
			.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`)
			.join(' ')
	);
	const corners = $derived([
		{ id: 'attack' as const, point: shape.attack, hint: 'Attack rate' },
		{ id: 'decay' as const, point: shape.decay, hint: 'Decay rate and sustain level' },
		{ id: 'release' as const, point: shape.release, hint: 'Release rate' }
	]);

	function startDrag(event: PointerEvent, corner: Corner): void {
		if (event.button !== 0) return;
		(event.currentTarget as SVGElement).setPointerCapture(event.pointerId);
		dragged = corner;
	}

	function changeFor(corner: Corner, x: number, y: number): Partial<FmEnvelope> {
		if (corner === 'attack') return { ar: rateFromSpan(x, rateMax.ar, WIDTH) };
		if (corner === 'release')
			return { rr: rateFromSpan(x - shape.keyOff.x, rateMax.rr, WIDTH) };
		const dr = rateFromSpan(x - shape.attack.x, rateMax.dr, WIDTH);
		return dr === 0 ? { dr } : { dr, sl: sustainFromY(y, HEIGHT) };
	}

	function drag(event: PointerEvent): void {
		const matrix = svg?.getScreenCTM();
		if (!dragged || !matrix) return;
		const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(
			matrix.inverse()
		);
		const change = changeFor(dragged, x, y);
		const keys = Object.keys(change) as (keyof FmEnvelope)[];
		if (keys.some((key) => change[key] !== envelope[key])) onChange(change);
	}
</script>

<svg
	bind:this={svg}
	viewBox="{-PADDING} {-PADDING} {WIDTH + PADDING * 2} {HEIGHT + PADDING * 2}"
	class="block w-full touch-none rounded bg-[var(--color-app-surface-secondary)] select-none"
	role="group"
	aria-label={label}>
	<line
		x1={shape.keyOff.x}
		x2={shape.keyOff.x}
		y1="0"
		y2={HEIGHT}
		stroke="var(--color-app-text-muted)"
		stroke-dasharray="2 3">
		<title>Key off</title>
	</line>
	<polygon points="{line} 0,{HEIGHT}" fill={color} fill-opacity="0.15" />
	<polyline points={line} fill="none" stroke={color} stroke-width="1.5" stroke-linejoin="round" />
	{#each corners as { id, point, hint } (id)}
		<circle
			cx={point.x}
			cy={point.y}
			r={dragged === id ? 5 : 4}
			fill={color}
			stroke="var(--color-app-surface-secondary)"
			stroke-width="1.5"
			pointer-events="none" />
		<circle
			cx={point.x}
			cy={point.y}
			r="9"
			role="presentation"
			fill="transparent"
			class="cursor-grab active:cursor-grabbing"
			onpointerdown={(event) => startDrag(event, id)}
			onpointermove={drag}
			onpointerup={() => (dragged = null)}
			onpointercancel={() => (dragged = null)}>
			<title>{hint}</title>
		</circle>
	{/each}
</svg>
