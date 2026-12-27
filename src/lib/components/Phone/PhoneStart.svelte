<script lang="ts">
	import { newSongOptions } from '../../config/app-menu';
	import { getDemoMenuItems } from '../../config/demo-songs';
	import { ACTION_OPEN_ANY } from '../../services/file/project/file-import';

	let { onselect }: { onselect: (action: string) => void } = $props();

	const rowClass =
		'block min-h-11 w-full border-t border-[var(--color-app-border)] px-4 py-2 text-left active:bg-[var(--color-app-surface-hover)]';
</script>

<div
	class="phone:landscape:grid phone:landscape:grid-cols-2 phone:landscape:overflow-hidden h-full overflow-y-auto text-sm *:overflow-y-auto *:pb-4">
	<section aria-label="New or existing song">
		<h2 class="px-4 pt-4 pb-1 font-semibold">Start a new song</h2>
		{#each newSongOptions as { label, action, examples } (action)}
			<button type="button" class={rowClass} onclick={() => onselect(action)}>
				{label}
				<span class="block text-xs text-[var(--color-app-text-tertiary)]">{examples}</span>
			</button>
		{/each}
		<h2 class="px-4 pt-4 pb-1 font-semibold">Open a song</h2>
		<button type="button" class={rowClass} onclick={() => onselect(ACTION_OPEN_ANY)}>
			Open file
			<span class="block text-xs text-[var(--color-app-text-tertiary)]">
				A Bitphase song or a tracker module
			</span>
		</button>
	</section>
	<section aria-label="Demo songs">
		<h2 class="px-4 pt-4 pb-1 font-semibold">Demo songs</h2>
		{#each getDemoMenuItems() as { type, label, action }, index (index)}
			{#if type === 'header'}
				<h3 class="px-4 pt-3 pb-1 text-xs text-[var(--color-app-text-tertiary)]">
					{label}
				</h3>
			{:else if action}
				<button type="button" class={rowClass} onclick={() => onselect(action)}>
					{label}
				</button>
			{/if}
		{/each}
	</section>
</div>
