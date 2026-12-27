<script lang="ts">
	import type PatternOrder from '../Song/PatternOrder.svelte';
	import { patternKeys } from './pattern-keys';
	import PhoneKeyGrid from './PhoneKeyGrid.svelte';

	let {
		order,
		orderIndex,
		patternOrder
	}: {
		order: PatternOrder;
		orderIndex: number;
		patternOrder: number[];
	} = $props();

	/** Counts from 00 and looks like the numbers in the order list. */
	const number = (value = 0) => String(value).padStart(2, '0');

	const digits = patternKeys({ type: 'dec', isEffect: false, charOffset: 0, usesTable: false });

	const actions = $derived([
		...order.positionActions(orderIndex),
		{ label: 'Move left', action: 'move-earlier', disabled: orderIndex === 0 },
		{
			label: 'Move right',
			action: 'move-later',
			disabled: orderIndex >= patternOrder.length - 1
		}
	]);
</script>

<div class="flex h-full flex-col">
	<p class="shrink-0 truncate px-3 py-1.5 text-[var(--color-app-text-tertiary)]">
		Position {number(orderIndex)} · Pattern {number(patternOrder[orderIndex])} (type to change)
	</p>
	<div class="h-11 shrink-0">
		<PhoneKeyGrid
			keys={digits}
			rows={1}
			onpress={(digit) => order.enterDigit(digit)}
			onrelease={() => {}} />
	</div>
	<div class="mt-px grid min-h-0 flex-1 auto-rows-fr grid-cols-3 gap-px">
		{#each actions as { label, action, disabled } (action)}
			<button
				type="button"
				class="bg-[var(--color-app-surface)] px-1 leading-tight disabled:opacity-40"
				disabled={typeof disabled === 'function' ? disabled() : disabled}
				onclick={() => action && order.runPositionAction(action, orderIndex)}>
				{label}
			</button>
		{/each}
	</div>
</div>
