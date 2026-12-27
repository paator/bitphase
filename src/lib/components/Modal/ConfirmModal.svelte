<script lang="ts">
	import Button from '../Button/Button.svelte';
	import { ModalPanel } from '../ModalPanel';

	let {
		message,
		title = 'Confirm',
		confirmLabel = 'Confirm',
		cancelLabel = 'Cancel',
		resolve,
		dismiss
	} = $props<{
		message: string;
		title?: string;
		confirmLabel?: string;
		cancelLabel?: string;
		resolve?: (value?: any) => void;
		dismiss?: (error?: any) => void;
	}>();

	function handleConfirm() {
		resolve?.(true);
	}

	function handleCancel() {
		resolve?.(false);
	}
</script>

<ModalPanel {title} width="w-96" compact>
	{#snippet children()}
		<p class="text-[var(--color-app-text-tertiary)]">{message}</p>
	{/snippet}

	{#snippet footer()}
		<Button variant="secondary" onclick={handleCancel}>{cancelLabel}</Button>
		<Button variant="primary" onclick={handleConfirm}>{confirmLabel}</Button>
	{/snippet}
</ModalPanel>
