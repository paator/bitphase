<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import IconCarbonChevronLeft from '~icons/carbon/chevron-left';
	import IconCarbonChevronRight from '~icons/carbon/chevron-right';
	import type { PreviewControls } from '../../chips/base/preview-playground.svelte';
	import { editorStateStore } from '../../stores/editor-state.svelte';
	import { blockTouchGestures } from '../../utils/block-touch-gestures';
	import { pianoKeys } from './phone-keyboard';

	let {
		controls,
		slides = true,
		onpress
	}: {
		controls: Pick<PreviewControls, 'pressNote' | 'releaseNote'> | null;
		/** Whether a finger that slides over the keys plays each of them. */
		slides?: boolean;
		onpress?: () => void;
	} = $props();

	const TWO_OCTAVE_WIDTH = 560;

	let width = $state(0);
	/** The note under each finger. */
	let held = $state<Record<number, string>>({});

	const octave = $derived(editorStateStore.octave);
	const range = $derived(editorStateStore.octaveRange);
	const octaveCount = $derived(width >= TWO_OCTAVE_WIDTH ? 2 : 1);
	const keys = $derived(pianoKeys(octave, Math.min(octaveCount, range.max - octave + 1)));
	const heldNotes = $derived(new Set(Object.values(held)));

	function noteAt(event: PointerEvent): string | undefined {
		const element = document.elementFromPoint(event.clientX, event.clientY);
		return element?.closest<HTMLElement>('[data-note]')?.dataset.note;
	}

	function release(pointerId: number): void {
		if (!(pointerId in held)) return;
		controls?.releaseNote(`touch-${pointerId}`);
		delete held[pointerId];
	}

	function play(event: PointerEvent): void {
		const note = noteAt(event);
		if (note === held[event.pointerId]) return;
		release(event.pointerId);
		if (!note) return;
		controls?.pressNote(`touch-${event.pointerId}`, note);
		held[event.pointerId] = note;
	}

	function handlePointerDown(event: PointerEvent & { currentTarget: HTMLElement }): void {
		if (event.button !== 0) return;
		event.preventDefault();
		event.currentTarget.setPointerCapture(event.pointerId);
		onpress?.();
		play(event);
	}

	$effect(() => {
		// Keys can be held before the preview has loaded. They sound as soon as it is ready.
		const ready = controls;
		if (!ready) return;
		untrack(() => {
			for (const [pointerId, note] of Object.entries(held)) {
				ready.pressNote(`touch-${pointerId}`, note);
			}
		});
	});

	onDestroy(() => {
		for (const pointerId of Object.keys(held)) release(Number(pointerId));
	});
</script>

{#snippet octaveButton(label: string, Icon: typeof IconCarbonChevronLeft, target: number)}
	<button
		type="button"
		aria-label={label}
		class="flex w-9 shrink-0 items-center justify-center bg-[var(--color-app-surface)] disabled:opacity-40"
		disabled={target < range.min || target > range.max}
		onclick={() => editorStateStore.setOctave(target)}>
		<Icon class="h-4 w-4" />
	</button>
{/snippet}

<div class="phone:landscape:h-20 flex h-24 shrink-0 border-t border-[var(--color-app-border)]">
	{@render octaveButton('Lower octave', IconCarbonChevronLeft, octave - 1)}
	<div
		bind:clientWidth={width}
		{@attach blockTouchGestures}
		role="group"
		aria-label="Keyboard"
		class="relative min-w-0 flex-1 touch-none select-none"
		onpointerdown={handlePointerDown}
		onpointermove={(event) => slides && event.pointerId in held && play(event)}
		onpointerup={(event) => release(event.pointerId)}
		onpointercancel={(event) => release(event.pointerId)}
		oncontextmenu={(event) => event.preventDefault()}>
		{#each keys as { note, isBlack, left, width: keyWidth, label } (note)}
			<div
				data-note={note}
				style="left: {left}%; width: {keyWidth}%"
				class={[
					'absolute top-0 flex items-end justify-center rounded-b border border-[var(--color-app-border)] pb-1 text-[10px]',
					isBlack ? 'z-10 h-3/5' : 'h-full',
					heldNotes.has(note)
						? 'bg-[var(--color-app-primary)] text-[var(--color-app-on-primary)]'
						: isBlack
							? 'bg-[var(--color-app-background)]'
							: 'bg-[var(--color-app-text-secondary)] text-[var(--color-app-background)]'
				]}>
				{label}
			</div>
		{/each}
	</div>
	{@render octaveButton('Higher octave', IconCarbonChevronRight, octave + 1)}
</div>
