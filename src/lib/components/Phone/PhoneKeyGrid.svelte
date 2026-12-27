<script lang="ts">
	import { onDestroy } from 'svelte';
	import { blockTouchGestures } from '../../utils/block-touch-gestures';
	import type { PatternKey } from './pattern-keys';

	let {
		keys,
		rows: fixedRows,
		onpress,
		onrelease
	}: {
		keys: PatternKey[];
		rows?: number;
		onpress: (key: string) => void;
		onrelease: (key: string) => void;
	} = $props();

	/** Named keys need more width, and more than two rows of plain keys get too low. */
	const rows = $derived.by(() => {
		if (fixedRows) return fixedRows;
		if (keys.length <= 4) return 1;
		if (keys.some(({ name }) => name)) return 3;
		return keys.length > 20 ? 4 : 2;
	});
	const columns = $derived(Math.ceil(keys.length / rows));

	/** The key under each finger. */
	let held = $state<Record<number, string>>({});
	const heldKeys = $derived(new Set(Object.values(held)));

	function press(event: PointerEvent & { currentTarget: HTMLElement }, key: string): void {
		if (event.button !== 0) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		held[event.pointerId] = key;
		onpress(key);
	}

	function release(pointerId: number): void {
		if (!(pointerId in held)) return;
		onrelease(held[pointerId]);
		delete held[pointerId];
	}

	onDestroy(() => {
		for (const pointerId of Object.keys(held)) release(Number(pointerId));
	});
</script>

<div
	{@attach blockTouchGestures}
	role="group"
	aria-label="Values"
	class="grid h-full touch-none auto-rows-fr gap-px select-none [font-variant-ligatures:none]"
	style="grid-template-columns: repeat({columns}, minmax(0, 1fr))">
	{#each keys as { key, label, name } (key)}
		<button
			type="button"
			aria-label={name ? `${label}, ${name}` : label}
			class={[
				'flex min-w-0 flex-col items-center justify-center font-mono text-base leading-tight',
				heldKeys.has(key)
					? 'bg-[var(--color-app-primary)] text-[var(--color-app-on-primary)]'
					: 'bg-[var(--color-app-surface-hover)]'
			]}
			onpointerdown={(event) => press(event, key)}
			onpointerup={(event) => release(event.pointerId)}
			onpointercancel={(event) => release(event.pointerId)}
			onclick={(event) => {
				// A screen reader or a hardware keyboard clicks without a pointer.
				if (event.detail !== 0) return;
				onpress(key);
				onrelease(key);
			}}>
			{label}
			{#if name}
				<span class="line-clamp-2 px-0.5 text-center font-sans text-[10px]">{name}</span>
			{/if}
		</button>
	{/each}
</div>
