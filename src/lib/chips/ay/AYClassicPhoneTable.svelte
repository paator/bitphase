<script lang="ts">
	import type { Snippet } from 'svelte';
	import IconCarbonRepeat from '~icons/carbon/repeat';
	import IconCarbonAdd from '~icons/carbon/add';
	import RowResizeHandle from '../../components/RowResizeHandle/RowResizeHandle.svelte';
	import { formatRowEditorNumber } from '../../utils/row-editor-numeric';
	import { touchPaint } from '../../utils/touch-paint';

	let {
		count,
		loop,
		columns,
		maxRows,
		asHex,
		headings,
		cells,
		setLoop,
		resize,
		remove,
		timer = false
	}: {
		count: number;
		columns: number;
		loop: number;
		maxRows: number;
		asHex: boolean;
		headings: Snippet;
		cells: Snippet<[number]>;
		setLoop: (index: number) => void;
		resize: (count: number) => void;
		remove: (index: number) => void;
		timer?: boolean;
	} = $props();

	let openRow = $state<number | null>(null);
	function apply(action: () => void) {
		openRow = null;
		action();
	}
</script>

<div class="phone-rows" class:timer {@attach touchPaint}>
	<p class="my-1.5 text-[11px] text-[var(--color-app-text-tertiary)]">
		Tap a row number to set the loop, trim or delete.
	</p>
	<table
		class="row-editor-table w-full table-fixed border-collapse bg-[var(--color-app-surface)] font-mono text-xs select-none">
		<thead
			class="sticky top-10 z-10 bg-[var(--color-app-surface-secondary)] font-sans text-[11px] text-[var(--color-app-text-tertiary)]">
			<tr class="h-8">
				<th class="w-11">Row</th>
				{@render headings()}
			</tr>
		</thead>
		<tbody>
			{#each { length: count } as _, index (index)}
				{@const number = formatRowEditorNumber(index, asHex)}
				<tr class="h-10">
					<th scope="row" class="border border-[var(--color-app-border)] p-0">
						<button
							type="button"
							class={[
								'flex h-10 w-full items-center justify-center gap-0.5 border-l-2',
								index >= loop && loop >= 0
									? 'border-[var(--color-app-primary)]'
									: 'border-transparent',
								openRow === index
									? 'bg-[var(--color-app-surface-active)]'
									: 'bg-[var(--color-app-surface-secondary)]'
							]}
							aria-expanded={openRow === index}
							aria-label={`Row ${number}${loop === index ? ', loop start' : ''} actions`}
							onclick={() => (openRow = openRow === index ? null : index)}>
							{#if loop === index}<IconCarbonRepeat
									class="h-3 w-3 text-[var(--color-app-primary)]" />{/if}
							{number}
						</button>
					</th>
					{@render cells(index)}
				</tr>
				{#if openRow === index}
					<tr>
						<td colspan={columns + 1} class="p-0">
							<div
								class="flex gap-px bg-[var(--color-app-border)] font-sans *:h-11 *:flex-1 *:bg-[var(--color-app-surface-hover)] *:disabled:opacity-40">
								<button type="button" onclick={() => apply(() => setLoop(index))}
									>Set loop</button>
								<button
									type="button"
									disabled={index === count - 1}
									onclick={() => apply(() => resize(index + 1))}
									>Trim after</button>
								<button
									type="button"
									disabled={count <= 1}
									class="text-[var(--color-pattern-note-off)]"
									onclick={() => apply(() => remove(index))}>Delete row</button>
							</div>
						</td>
					</tr>
				{/if}
			{/each}
		</tbody>
	</table>
	<div class="flex items-center border-b border-[var(--color-app-border)]">
		<button
			type="button"
			class="flex h-11 flex-1 items-center justify-center gap-1 disabled:opacity-40"
			disabled={count >= maxRows}
			onclick={() => apply(() => resize(count + 1))}
			><IconCarbonAdd class="h-4 w-4" />Add row</button>
		<div class="flex-1">
			<RowResizeHandle
				rowCount={count}
				onRowCountChange={(n) => apply(() => resize(n))}
				rowHeightPx={40}
				{maxRows} />
		</div>
	</div>
</div>

<style>
	.phone-rows :global(td) {
		min-width: 0;
		padding-inline: 1px;
	}
	.phone-rows :global(input) {
		height: 36px;
		padding-inline: 1px;
		text-align: center;
		font-size: 13px;
		scroll-margin-top: 5rem;
	}
	.timer :global(.timer-steps-column button) {
		width: 34px;
		height: 36px;
	}
</style>
