<script lang="ts">
	let {
		label,
		title,
		active,
		color,
		onToggle
	}: {
		label: string;
		title: string;
		active: boolean;
		color: string;
		onToggle: () => void;
	} = $props();
</script>

<button
	type="button"
	{title}
	aria-pressed={active}
	class="phone:gap-1 phone:px-1 flex cursor-pointer items-center gap-1.5 rounded border border-[var(--color-app-border)] px-2 py-1 text-[10px] hover:bg-[var(--color-app-surface-hover)] pointer-coarse:min-h-9 {active
		? 'bg-[var(--color-app-surface-hover)] text-[var(--color-app-text-primary)]'
		: 'text-[var(--color-app-text-muted)]'}"
	onclick={onToggle}>
	<span
		class="h-1.5 w-1.5 shrink-0 rounded-full"
		style:background={active ? color : 'var(--color-app-surface-active)'}></span>
	{label}
</button>
