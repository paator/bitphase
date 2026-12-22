<script lang="ts">
	import { pt3ModeGuide } from '../../chips/ay/pt3-mode-guide';
	import Button from '../Button/Button.svelte';
	import { ModalPanel } from '../ModalPanel';

	let {
		enabled,
		songCount,
		resolve
	}: {
		enabled: boolean;
		songCount: number;
		resolve?: (confirmed: boolean) => void;
	} = $props();

	const guide = $derived(pt3ModeGuide(enabled, songCount));
</script>

<ModalPanel title={guide.title} width="w-[640px]" compact>
	{#snippet children()}
		<div
			class="flex flex-col gap-2.5 text-xs leading-normal text-[var(--color-app-text-secondary)]">
			<p>{guide.intro}</p>
			<p
				class="border-l-2 border-[var(--color-app-primary)] pl-2 text-[var(--color-app-text-primary)]">
				{guide.note}
			</p>
			{#each guide.sections as section (section.title)}
				<section class="flex flex-col gap-1">
					<h3 class="font-bold text-[var(--color-app-text-primary)]">{section.title}</h3>
					<ul class="list-disc space-y-0.5 pl-4">
						{#each section.items as item (item)}
							<li>{item}</li>
						{/each}
					</ul>
				</section>
			{/each}
		</div>
	{/snippet}

	{#snippet footer()}
		<Button variant="secondary" onclick={() => resolve?.(false)}>Cancel</Button>
		<Button variant="primary" onclick={() => resolve?.(true)}>{guide.confirmLabel}</Button>
	{/snippet}
</ModalPanel>
