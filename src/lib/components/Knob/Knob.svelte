<script lang="ts">
	const START_ANGLE = -135;
	const SWEEP = 270;
	const RADIUS = 15;
	const CENTER = 20;
	const FULL_TURN_PX = 130;
	const MIN_STEP_PX = 4;

	let {
		value,
		min = 0,
		max,
		label,
		title = label,
		display,
		color = 'var(--color-app-secondary)',
		inverted = false,
		disabled = false,
		onChange
	}: {
		value: number;
		min?: number;
		max: number;
		label: string;
		title?: string;
		/** Text under the knob, the value by default */
		display?: string;
		color?: string;
		/** Turning clockwise lowers the value */
		inverted?: boolean;
		disabled?: boolean;
		onChange: (value: number) => void;
	} = $props();

	const valueText = $derived(display ?? String(value));
	const travel = $derived(max - min);
	const position = $derived(inverted ? max - value : value - min);
	const angle = $derived(START_ANGLE + (position / travel) * SWEEP);

	let drag: { y: number; position: number } | null = null;

	function pointAt(degrees: number, radius: number): string {
		const radians = ((degrees - 90) * Math.PI) / 180;
		const x = CENTER + radius * Math.cos(radians);
		const y = CENTER + radius * Math.sin(radians);
		return `${x.toFixed(2)} ${y.toFixed(2)}`;
	}

	function arc(from: number, to: number): string {
		const large = to - from > 180 ? 1 : 0;
		return `M ${pointAt(from, RADIUS)} A ${RADIUS} ${RADIUS} 0 ${large} 1 ${pointAt(to, RADIUS)}`;
	}

	const trackPath = arc(START_ANGLE, START_ANGLE + SWEEP);

	function moveTo(nextPosition: number): void {
		const clamped = Math.max(0, Math.min(travel, Math.round(nextPosition)));
		if (clamped === position) return;
		onChange(inverted ? max - clamped : min + clamped);
	}

	function handlePointerDown(event: PointerEvent): void {
		if (disabled || event.button !== 0) return;
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		drag = { y: event.clientY, position };
	}

	function handlePointerMove(event: PointerEvent): void {
		if (!drag) return;
		const stepPx = Math.max(MIN_STEP_PX, FULL_TURN_PX / travel);
		moveTo(drag.position + (drag.y - event.clientY) / stepPx);
	}

	function handleKeyDown(event: KeyboardEvent): void {
		if (disabled) return;
		const target = {
			ArrowUp: position + 1,
			ArrowRight: position + 1,
			ArrowDown: position - 1,
			ArrowLeft: position - 1,
			Home: 0,
			End: travel
		}[event.key];
		if (target === undefined) return;
		event.preventDefault();
		event.stopPropagation();
		moveTo(target);
	}
</script>

<div class="flex min-w-0 flex-col items-center gap-0.5 select-none" {title}>
	<span class="max-w-full truncate text-[10px] text-[var(--color-app-text-muted)]">{label}</span>
	<div
		role="slider"
		tabindex={disabled ? -1 : 0}
		aria-label={label}
		aria-valuemin={min}
		aria-valuemax={max}
		aria-valuenow={value}
		aria-valuetext={valueText}
		aria-disabled={disabled}
		class="touch-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-app-primary)] {disabled
			? 'opacity-40'
			: 'cursor-ns-resize'}"
		onpointerdown={handlePointerDown}
		onpointermove={handlePointerMove}
		onpointerup={() => (drag = null)}
		onpointercancel={() => (drag = null)}
		onkeydown={handleKeyDown}>
		<svg viewBox="0 0 40 40" class="block h-9 w-9" aria-hidden="true">
			<path
				d={trackPath}
				fill="none"
				stroke="var(--color-app-surface-active)"
				stroke-width="3"
				stroke-linecap="round" />
			{#if position > 0}
				<path
					d={arc(START_ANGLE, angle)}
					fill="none"
					stroke={color}
					stroke-width="3"
					stroke-linecap="round" />
			{/if}
			<circle cx={CENTER} cy={CENTER} r="10.5" fill="var(--color-app-surface-hover)" />
			<path
				d="M {pointAt(angle, 4)} L {pointAt(angle, 9)}"
				stroke="var(--color-app-text-primary)"
				stroke-width="2"
				stroke-linecap="round" />
		</svg>
	</div>
	<span class="font-mono text-[11px] text-[var(--color-app-text-secondary)]">{valueText}</span>
</div>
