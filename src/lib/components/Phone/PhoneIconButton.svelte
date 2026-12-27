<script lang="ts">
	import type { Component } from 'svelte';

	let {
		label,
		icon: Icon,
		caption,
		disabled = false,
		pressed,
		onclick
	}: {
		label: string;
		icon: Component<{ class?: string }>;
		/** Small text under the icon. */
		caption?: string;
		disabled?: boolean;
		/** Set for a button that turns something on and off. */
		pressed?: boolean;
		onclick: () => void;
	} = $props();
</script>

<button
	type="button"
	aria-label={label}
	aria-pressed={pressed}
	title={label}
	{disabled}
	class={[
		'flex h-11 w-11 min-w-0 flex-col items-center justify-center disabled:opacity-40',
		pressed ? 'text-[var(--color-app-secondary)]' : 'text-[var(--color-app-text-secondary)]'
	]}
	{onclick}>
	<Icon class="h-5 w-5 shrink-0" />
	{#if caption}
		<span class="text-[10px] leading-3 text-[var(--color-pattern-note-off)]">{caption}</span>
	{/if}
</button>
