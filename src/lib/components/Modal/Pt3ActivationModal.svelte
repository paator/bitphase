<script lang="ts">
	import Button from '../Button/Button.svelte';
	import { ModalPanel } from '../ModalPanel';

	let { issues, resolve } = $props<{
		issues: string[];
		resolve?: () => void;
	}>();
</script>

<ModalPanel title="PT3 compatibility mode could not be enabled" width="w-[460px]" compact>
	{#snippet children()}
		<p class="mb-2 text-[var(--color-app-text-primary)]">
			This song uses things that a .pt3 file can’t store. Nothing has changed. Fix these, then
			turn the mode on again:
		</p>
		<ul class="list-disc space-y-2 pl-4 text-[var(--color-app-text-secondary)]">
			{#each issues as issue (issue)}
				<li>{issue}</li>
			{/each}
		</ul>
	{/snippet}

	{#snippet footer()}
		<Button variant="primary" onclick={() => resolve?.()}>OK</Button>
	{/snippet}
</ModalPanel>
