<script lang="ts">
	import { OPN_ALGORITHMS } from './algorithm';
	import { isOpnCarrier } from './patch';
	import { OPN_CARRIER_COLOR, OPN_MODULATOR_COLOR } from './voice-labels';

	const COLUMN_WIDTH = 20;
	const ROW_HEIGHT = 14;
	const BOX_WIDTH = 13;
	const BOX_HEIGHT = 11;
	const VIEW_WIDTH = 4 * COLUMN_WIDTH - 5;
	const VIEW_HEIGHT = 4 * ROW_HEIGHT;

	let { algorithm }: { algorithm: number } = $props();

	const layout = $derived(OPN_ALGORITHMS[algorithm]!);
	const boxes = $derived(
		layout.columns.map((column, operator) => ({
			x: column * COLUMN_WIDTH,
			y: layout.rows[operator]! * ROW_HEIGHT,
			color: isOpnCarrier(algorithm, operator) ? OPN_CARRIER_COLOR : OPN_MODULATOR_COLOR
		}))
	);

	function centeredStart(positions: number[], boxSize: number, viewSize: number): number {
		return (Math.min(...positions) + Math.max(...positions) + boxSize - viewSize) / 2;
	}

	const viewBox = $derived(
		[
			centeredStart(
				boxes.map(({ x }) => x),
				BOX_WIDTH,
				VIEW_WIDTH
			),
			centeredStart(
				boxes.map(({ y }) => y),
				BOX_HEIGHT,
				VIEW_HEIGHT
			),
			VIEW_WIDTH,
			VIEW_HEIGHT
		].join(' ')
	);
</script>

<svg {viewBox} class="block h-full w-full" aria-hidden="true">
	{#each layout.connections as [from, to] (`${from}-${to}`)}
		<line
			x1={boxes[from]!.x + BOX_WIDTH}
			y1={boxes[from]!.y + BOX_HEIGHT / 2}
			x2={boxes[to]!.x}
			y2={boxes[to]!.y + BOX_HEIGHT / 2}
			stroke="var(--color-app-text-muted)" />
	{/each}
	{#each boxes as { x, y, color }, operator (operator)}
		<rect
			{x}
			{y}
			width={BOX_WIDTH}
			height={BOX_HEIGHT}
			rx="2"
			fill={color}
			fill-opacity="0.2"
			stroke={color} />
		<text
			x={x + BOX_WIDTH / 2}
			y={y + BOX_HEIGHT / 2 + 3}
			text-anchor="middle"
			font-size="8"
			fill="var(--color-app-text-primary)">{operator + 1}</text>
	{/each}
</svg>
