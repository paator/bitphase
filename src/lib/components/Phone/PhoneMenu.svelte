<script lang="ts">
	import IconCarbonChevronDown from '~icons/carbon/chevron-down';
	import type { MenuItem } from '../Menu/types';

	let {
		items,
		onselect
	}: {
		items: MenuItem[];
		onselect: (action: string) => void;
	} = $props();

	const rowClass =
		'flex min-h-11 w-full items-center px-4 text-left active:bg-[var(--color-app-surface-hover)] disabled:opacity-40';
</script>

{#snippet list(entries: MenuItem[])}
	{#each entries as { label, type, action, items: nested, disabled }, index (index)}
		{#if type === 'header'}
			<h3 class="px-4 pt-3 pb-1 text-xs text-[var(--color-app-text-tertiary)]">{label}</h3>
		{:else if nested}
			<details>
				<summary class="{rowClass} cursor-pointer list-none justify-between">
					{label}
					<IconCarbonChevronDown class="h-4 w-4 text-[var(--color-app-text-muted)]" />
				</summary>
				<div class="ml-4 border-l border-[var(--color-app-border)]">
					{@render list(nested)}
				</div>
			</details>
		{:else if action}
			<button
				type="button"
				class={rowClass}
				disabled={typeof disabled === 'function' ? disabled() : disabled}
				onclick={() => onselect(action)}>
				{label}
			</button>
		{/if}
	{/each}
{/snippet}

<nav
	class="absolute inset-0 z-30 overflow-y-auto overscroll-contain bg-[var(--color-app-surface-secondary)] pb-4 text-sm"
	aria-label="Menu">
	{#each items as { label, action, items: nested } (label)}
		<section class="border-b border-[var(--color-app-border)] py-1">
			{#if nested}
				<h2 class="px-4 pt-2 pb-1 font-semibold">{label}</h2>
				{@render list(nested)}
			{:else}
				{@render list([{ label, action }])}
			{/if}
		</section>
	{/each}
</nav>
