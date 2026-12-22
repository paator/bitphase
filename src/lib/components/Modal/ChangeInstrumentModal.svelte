<script lang="ts">
	import { instrumentIdToNumber } from '../../utils/instrument-id';
	import Button from '../Button/Button.svelte';
	import { ModalPanel } from '../ModalPanel';

	const NONE_ID = '';

	interface InstrumentChoice {
		id: string;
		label?: string;
		name: string;
		color?: string;
	}

	let {
		resolve,
		onCloseRef,
		instruments = [],
		currentInstrumentId = null
	}: {
		resolve?: (value?: number) => void;
		onCloseRef?: { current: (() => void) | null };
		instruments?: InstrumentChoice[];
		currentInstrumentId?: string | null;
	} = $props();

	let pickedId = $state<string | null>(null);
	let query = $state('');
	let searchInput = $state<HTMLInputElement | null>(null);

	const choices = $derived.by(() => {
		const none: InstrumentChoice = { id: NONE_ID, name: 'None' };
		const list = [none, ...instruments];
		const needle = query.trim().toLowerCase();
		if (!needle) return list;
		return list.filter((choice) => {
			const label = choice.id === NONE_ID ? '..' : (choice.label ?? choice.id);
			return (
				label.toLowerCase().includes(needle) || choice.name.toLowerCase().includes(needle)
			);
		});
	});

	const activeId = $derived.by(() => {
		if (pickedId !== null && choices.some((choice) => choice.id === pickedId)) return pickedId;
		if (
			pickedId === null &&
			currentInstrumentId &&
			choices.some((choice) => choice.id === currentInstrumentId)
		) {
			return currentInstrumentId;
		}
		return choices[0]?.id ?? null;
	});

	function handleCancel() {
		resolve?.(undefined);
	}

	function confirm(id: string) {
		if (id === NONE_ID) {
			resolve?.(0);
			return;
		}
		const instrument = instrumentIdToNumber(id);
		if (instrument <= 0) return;
		resolve?.(instrument);
	}

	function handleConfirm() {
		if (activeId === null) return;
		confirm(activeId);
	}

	function moveSelection(delta: number) {
		if (activeId === null) return;
		const index = choices.findIndex((choice) => choice.id === activeId);
		const next = choices[index + delta];
		if (next) pickedId = next.id;
	}

	function handleSearchKeyDown(event: KeyboardEvent) {
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			moveSelection(1);
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			moveSelection(-1);
		} else if (event.key === 'Enter') {
			event.preventDefault();
			handleConfirm();
		}
	}

	$effect(() => {
		searchInput?.focus();
	});

	$effect(() => {
		if (!onCloseRef) return;
		onCloseRef.current = handleCancel;
		return () => {
			onCloseRef.current = null;
		};
	});
</script>

<ModalPanel
	title="Change instrument"
	subtitle="Notes and existing instruments in the selection. Empty rows stay empty."
	width="w-96"
	compact>
	<div class="flex flex-col gap-2">
		<input
			type="text"
			bind:this={searchInput}
			bind:value={query}
			placeholder="Search instruments..."
			aria-label="Search instruments"
			class="w-full rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] px-2 py-1.5 text-xs text-[var(--color-app-text-primary)] placeholder-[var(--color-app-text-tertiary)] focus:border-[var(--color-app-primary)] focus:outline-none"
			onkeydown={handleSearchKeyDown} />
		<div
			class="h-52 overflow-y-auto rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)]"
			role="listbox"
			aria-label="Instruments">
			{#each choices as choice (choice.id === NONE_ID ? 'none' : choice.id)}
				{@const selected = choice.id === activeId}
				<button
					type="button"
					role="option"
					aria-selected={selected}
					data-instrument-id={choice.id === NONE_ID ? 'none' : choice.id}
					class={[
						'flex w-full cursor-pointer items-center gap-2 border-b border-[var(--color-app-border)] px-2 py-1.5 text-left last:border-b-0',
						selected
							? 'bg-[var(--color-app-primary)]'
							: 'bg-transparent hover:bg-[var(--color-app-surface-hover)]'
					]}
					onclick={() => (pickedId = choice.id)}
					ondblclick={() => confirm(choice.id)}>
					<span
						class="h-2 w-2 shrink-0 rounded-full"
						style:background={choice.color ?? 'transparent'}
						aria-hidden="true"></span>
					<span
						class={[
							'w-6 shrink-0 font-mono text-[0.65rem] font-semibold',
							selected
								? 'text-[var(--color-app-on-primary)]'
								: 'text-[var(--color-app-text-primary)]'
						]}>
						{choice.id === NONE_ID ? '..' : (choice.label ?? choice.id)}
					</span>
					<span
						class={[
							'min-w-0 truncate text-xs',
							selected
								? 'text-[var(--color-app-on-primary)]'
								: 'text-[var(--color-app-text-secondary)]'
						]}>
						{choice.name}
					</span>
				</button>
			{:else}
				<p class="px-2 py-6 text-center text-xs text-[var(--color-app-text-tertiary)]">
					No instruments found
				</p>
			{/each}
		</div>
	</div>

	{#snippet footer()}
		<Button variant="secondary" onclick={handleCancel}>Cancel</Button>
		<Button variant="primary" disabled={activeId === null} onclick={handleConfirm}>Change</Button>
	{/snippet}
</ModalPanel>
