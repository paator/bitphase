<script lang="ts">
	import { MAX_NOTES_LENGTH } from '../../models/project';
	import Button from '../Button/Button.svelte';
	import { ModalPanel } from '../ModalPanel';
	import TextArea from '../TextArea/TextArea.svelte';

	let {
		notes,
		resolve
	}: {
		notes: string;
		resolve?: (notes?: string) => void;
	} = $props();

	let draft = $derived(notes);
</script>

<ModalPanel title="Notes" width="w-[460px]" compact>
	{#snippet children()}
		<TextArea aria-label="Notes" bind:value={draft} rows={12} maxlength={MAX_NOTES_LENGTH} />
		<p class="text-right text-[var(--color-app-text-muted)]">
			{draft.length} / {MAX_NOTES_LENGTH}
		</p>
	{/snippet}

	{#snippet footer()}
		<Button variant="secondary" onclick={() => resolve?.()}>Cancel</Button>
		<Button variant="primary" onclick={() => resolve?.(draft)}>Save</Button>
	{/snippet}
</ModalPanel>
