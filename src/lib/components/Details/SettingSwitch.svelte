<script lang="ts">
	let {
		label,
		checked,
		onChange
	}: { label: string; checked: boolean; onChange: (value: boolean) => void } = $props();
</script>

<button
	type="button"
	role="switch"
	aria-checked={checked}
	class="group flex min-h-6 cursor-pointer items-center gap-1.5 rounded text-[10px] text-[var(--color-app-text-secondary)] hover:text-[var(--color-app-text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-app-secondary)] not-last:mr-1 pointer-coarse:min-h-9"
	onclick={() => onChange(!checked)}>
	<span
		aria-hidden="true"
		class="flex h-3.5 w-6 shrink-0 items-center rounded-full bg-[var(--color-app-surface-active)] p-0.5 motion-safe:transition-colors motion-safe:duration-200 motion-safe:ease-out group-aria-checked:bg-[var(--color-app-secondary)]">
		<span
			class="size-2.5 rounded-full bg-[var(--color-app-text-primary)] group-aria-checked:translate-x-2.5 group-aria-checked:bg-[var(--color-app-surface)] motion-safe:transition-[translate,background-color] motion-safe:duration-200 motion-safe:ease-out">
		</span>
	</span>
	{label}
</button>
