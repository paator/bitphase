<script lang="ts">
	import Button from '../Button/Button.svelte';
	import { ModalPanel } from '../ModalPanel';

	let { title, message, resolve } = $props<{
		title: string;
		message: string;
		resolve?: () => void;
	}>();
</script>

<ModalPanel {title} width="w-96" compact>
	{#snippet children()}
		<p class="text-[var(--color-app-text-tertiary)]">{message}</p>
	{/snippet}

	{#snippet footer()}
		<Button variant="primary" onclick={() => resolve?.()}>OK</Button>
	{/snippet}
</ModalPanel>
