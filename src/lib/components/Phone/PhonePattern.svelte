<script lang="ts">
	import { tick } from 'svelte';
	import IconCarbonArrowLeft from '~icons/carbon/arrow-left';
	import IconCarbonArrowRight from '~icons/carbon/arrow-right';
	import IconCarbonDelete from '~icons/carbon/delete';
	import IconCarbonEdit from '~icons/carbon/edit';
	import { PT3_FIELD_SLOTS } from '../../chips/ay/pt3-banks';
	import { patternEffectSections } from '../../chips/ay/pt3-effect-sections';
	import { patternEditingChip } from '../../chips/ay/pt3-pattern-editing';
	import {
		isEffectFieldKey,
		isNoteEquivalentFieldKey,
		resolveSchemaField
	} from '../../chips/base/channel-effect-columns';
	import { describePatternEffect, getEffectFromPattern } from '../../chips/base/effect-status';
	import { chipForCell } from '../../chips/composite/chip';
	import {
		ACTION_REDO,
		ACTION_SELECT_ALL,
		ACTION_UNDO,
		buildEditMenuItems
	} from '../../config/keybindings';
	import { filterInstrumentsForChip } from '../../services/instrument/instrument-filter';
	import { editorStateStore } from '../../stores/editor-state.svelte';
	import { playbackStore } from '../../stores/playback.svelte';
	import { projectStore } from '../../stores/project.svelte';
	import { instrumentIdLabel } from '../../utils/instrument-id';
	import { noteStringToMidiNote } from '../../utils/note-utils';
	import { NativeSelect } from '../NativeSelect';
	import PatternEditor from '../Song/PatternEditor.svelte';
	import PatternOrder from '../Song/PatternOrder.svelte';
	import type { PatternEditorCursor } from '../Song/types';
	import { specialNoteKeys, patternKeys } from './pattern-keys';
	import PhoneIconButton from './PhoneIconButton.svelte';
	import PhoneKeyboard from './PhoneKeyboard.svelte';
	import PhoneKeyGrid from './PhoneKeyGrid.svelte';
	import PhoneOrderPad from './PhoneOrderPad.svelte';
	import type { PhoneScreenProps } from './types';

	let {
		session,
		patternEditor = $bindable(),
		showsPlayer,
		ontoggleplayer,
		onaction
	}: PhoneScreenProps = $props();

	const MAX_STEP = 16;

	function rememberScroll(node: HTMLElement) {
		const index = songIndex;
		const positions = session.phoneScroll;
		const frame = requestAnimationFrame(() => {
			node.scrollLeft = positions.get(index) ?? 0;
			patternEditor?.scrollCursorIntoView();
		});
		const remember = () => positions.set(index, node.scrollLeft);
		node.addEventListener('scroll', remember);
		return () => {
			cancelAnimationFrame(frame);
			node.removeEventListener('scroll', remember);
		};
	}

	let cursor = $state.raw<PatternEditorCursor | null>(null);
	let showsCommands = $state(false);
	let patternOrderList = $state<PatternOrder | null>(null);
	let editsOrder = $state(false);

	const songIndex = $derived(session.activeSongIndex);
	const lane = $derived(session.laneOf(songIndex));
	const chipProcessor = $derived(session.chipProcessors[songIndex]);
	const song = $derived(projectStore.songs[songIndex]);
	const chip = $derived(chipProcessor && patternEditingChip(chipProcessor.chip, song));

	const cursorChip = $derived(
		chip && chipForCell(chip, cursor?.channelIndex ?? 0, song?.virtualChannelMap)
	);

	const pt3Mode = $derived(projectStore.pt3Mode);
	const orderIndex = $derived(session.orderIndex(songIndex));
	const patternOrder = $derived(projectStore.orderForSong(songIndex).patternOrder);

	const field = $derived(
		cursorChip && cursor?.fieldKey
			? resolveSchemaField(cursorChip.schema, cursor.fieldKey)
			: undefined
	);
	const takesNotes = $derived(
		field?.type === 'note' ||
			(editorStateStore.envelopeAsNote &&
				isNoteEquivalentFieldKey(cursorChip?.schema, cursor?.fieldKey ?? ''))
	);

	const effectAtCursor = $derived.by(() => {
		if (!cursorChip || !cursor?.fieldKey) return null;
		const pattern = projectStore.patterns[songIndex]?.find(
			({ id }) => id === patternOrder[orderIndex]
		);
		if (!pattern) return null;
		return getEffectFromPattern(
			pattern,
			session.row(songIndex),
			cursor.fieldKey,
			cursor.channelIndex,
			cursorChip.schema
		);
	});
	const effectHint = $derived(
		cursorChip ? describePatternEffect(effectAtCursor, cursorChip.hints) : null
	);

	const keys = $derived.by(() => {
		if (!cursorChip || !cursor?.fieldKey || !field) return [];
		return patternKeys(
			{
				type: field.type,
				isEffect: isEffectFieldKey(cursor.fieldKey, cursorChip.schema),
				charOffset: cursor.charOffset,
				usesTable: (effectAtCursor?.tableIndex ?? -1) >= 0,
				allowsTables: !pt3Mode,
				slots: pt3Mode ? PT3_FIELD_SLOTS[cursor.fieldKey] : undefined
			},
			patternEffectSections([cursorChip], pt3Mode).flatMap(({ hints }) => hints),
			cursorChip.schema.excludedEffectCommands
		);
	});

	const instrumentOptions = $derived(
		filterInstrumentsForChip(projectStore.bankInstruments, cursorChip?.type ?? '').map(
			({ id, name }) => ({
				value: id,
				label: `${instrumentIdLabel(id, pt3Mode)} ${name}`
			})
		)
	);
	$effect(() => {
		if (!cursorChip || instrumentOptions.length === 0) return;
		const current = editorStateStore.getCurrentInstrument(cursorChip.type);
		if (instrumentOptions.some(({ value }) => value === current)) return;
		editorStateStore.setCurrentInstrumentForChip(cursorChip.type, instrumentOptions[0].value);
	});

	const stepOptions = $derived(
		[...new Set([...Array(MAX_STEP + 1).keys(), editorStateStore.step])].map((step) => ({
			value: String(step),
			label: `Step ${step}`
		}))
	);

	const commands = $derived([
		{ label: 'Select more', action: ACTION_SELECT_ALL, disabled: playbackStore.isPlaying },
		...buildEditMenuItems().flatMap(({ label, action, disabled }) =>
			!action || action === ACTION_UNDO || action === ACTION_REDO
				? []
				: [
						{
							label,
							action,
							disabled: typeof disabled === 'function' ? disabled() : !!disabled
						}
					]
		)
	]);

	const noteControls = {
		pressNote(key: string, note: string) {
			const midiNote = noteStringToMidiNote(note);
			if (midiNote !== null) patternEditor?.enterMidiNote(midiNote, key);
		},
		releaseNote: (key: string) => patternEditor?.releaseKey(key)
	};

	function runCommand(action: string): void {
		if (action === ACTION_SELECT_ALL) patternEditor?.runEditorCommand(action);
		else void onaction({ action });
	}

	const hintKey = 'touchControlsHintSeen';
	let showHint = $state(false);
	$effect(() => {
		if (showsPlayer || !chip || localStorage.getItem(hintKey)) return;
		// Opening a demo can switch straight to Player before the first paint.
		let timeout: number;
		const frame = requestAnimationFrame(() => {
			localStorage.setItem(hintKey, 'true');
			showHint = true;
			timeout = window.setTimeout(() => (showHint = false), 6000);
		});
		return () => {
			cancelAnimationFrame(frame);
			clearTimeout(timeout);
			showHint = false;
		};
	});

	function edit(target: 'order' | 'pattern'): void {
		editsOrder = target === 'order';
	}
</script>

{#snippet keyGrid(shownKeys: typeof keys)}
	<PhoneKeyGrid
		keys={shownKeys}
		onpress={(key) => patternEditor?.enterKey(key)}
		onrelease={(key) => patternEditor?.releaseKey(key)} />
{/snippet}

{#if song && chip && chipProcessor}
	<div class="phone:landscape:flex-row flex h-full flex-col">
		<div class="flex min-h-0 min-w-0 flex-1 flex-col">
			{#if projectStore.songs.length > 1}
				<div
					class="flex shrink-0 bg-[var(--color-app-surface)]"
					role="group"
					aria-label="Chip">
					{#each session.chipProcessors as processor, index (index)}
						<button
							type="button"
							aria-pressed={index === songIndex}
							class={[
								'h-9 min-w-0 flex-1 truncate border-b-2 px-2',
								index === songIndex
									? 'border-[var(--color-app-primary)] text-[var(--color-app-text-primary)]'
									: 'border-transparent text-[var(--color-app-text-muted)]'
							]}
							onclick={() => (session.activeSongIndex = index)}>
							{index + 1}. {processor.chip.shortName ?? processor.chip.name}
						</button>
					{/each}
				</div>
			{/if}
			<div class="flex shrink-0 border-b border-[var(--color-app-border)]">
				<div class="min-w-0 flex-1" role="group" aria-label="Order">
					{#key lane}
						<PatternOrder
							bind:this={patternOrderList}
							songIndex={lane}
							isActive={editsOrder}
							horizontal
							bind:currentPatternOrderIndex={
								() => session.orderIndex(lane),
								(position) => session.setOrderIndex(lane, position)
							}
							bind:selectedRow={
								() => session.row(lane), (row) => session.setRow(lane, row)
							}
							onActivate={() => edit('order')}
							onPatternOrderEdited={async () => {
								await tick();
								patternEditor?.requestRedraw();
							}}
							onPatternSelect={(position, immediate) =>
								session.jumpToOrder(lane, position, immediate)} />
					{/key}
				</div>
				<button
					type="button"
					class="w-16 shrink-0 border-l border-[var(--color-app-border)] bg-[var(--color-app-surface-hover)] font-semibold text-[var(--color-app-secondary)]"
					onclick={ontoggleplayer}>
					{showsPlayer ? 'Edit' : 'Player'}
				</button>
			</div>
			<div class="relative min-h-0 flex-1">
				{#if showHint}
					<p
						role="status"
						class="pointer-events-none absolute inset-x-1 bottom-1 z-10 rounded bg-[var(--color-app-surface-hover)] px-2 py-1 text-center shadow">
						Hold and drag to select · Help → Touch controls
					</p>
				{/if}
				<div
					class="h-full min-w-0 overflow-x-auto overflow-y-hidden overscroll-none"
					{@attach rememberScroll}
					data-song-pattern-scroll>
					<div class="mx-auto h-full w-max">
						{#key `${songIndex}-${chip.type}-${chip.schema.globalTemplate}`}
							<PatternEditor
								bind:this={patternEditor}
								{session}
								{songIndex}
								{chip}
								{chipProcessor}
								isActive
								bind:currentPatternOrderIndex={
									() => session.orderIndex(songIndex),
									(position) => session.setOrderIndex(songIndex, position)
								}
								bind:selectedColumn={
									() => session.column(songIndex),
									(column) => session.setColumn(songIndex, column)
								}
								bind:selectedRow={
									() => session.row(songIndex),
									(row) => session.setRow(songIndex, row)
								}
								onfocus={() => edit('pattern')}
								onCursorChange={(next) => (cursor = next)}
								onaction={({ action }) => runCommand(action)} />
						{/key}
					</div>
				</div>
			</div>
		</div>
		{#if !showsPlayer}
			<div
				class="phone:landscape:h-auto phone:landscape:w-1/2 flex h-51 shrink-0 flex-col border-t border-[var(--color-app-border)]">
				{#if editsOrder && patternOrderList}
					<PhoneOrderPad order={patternOrderList} {orderIndex} {patternOrder} />
				{:else}
					<div
						class="flex h-11 shrink-0 items-center gap-1 bg-[var(--color-app-surface)] px-1">
						<PhoneIconButton
							label="Move left"
							icon={IconCarbonArrowLeft}
							onclick={() => patternEditor?.moveCursorColumn(-1)} />
						<PhoneIconButton
							label="Move right"
							icon={IconCarbonArrowRight}
							onclick={() => patternEditor?.moveCursorColumn(1)} />
						<label class="flex min-w-0 flex-1">
							<span class="sr-only">Instrument for new notes</span>
							<NativeSelect
								class="w-full min-w-0"
								value={editorStateStore.getCurrentInstrument(chip.type) ?? ''}
								options={instrumentOptions}
								onchange={(event) =>
									editorStateStore.setCurrentInstrumentForChip(
										chip.type,
										(event.currentTarget as HTMLSelectElement).value
									)} />
						</label>
						<label class="flex shrink-0">
							<span class="sr-only">Rows to move down after an entry</span>
							<NativeSelect
								value={String(editorStateStore.step)}
								options={stepOptions}
								onchange={(event) =>
									editorStateStore.setStep(
										Number((event.currentTarget as HTMLSelectElement).value)
									)} />
						</label>
						<PhoneIconButton
							label="Delete"
							icon={IconCarbonDelete}
							onclick={() => patternEditor?.deleteAtCursor()} />
						<PhoneIconButton
							label="Edit commands"
							icon={IconCarbonEdit}
							pressed={showsCommands}
							onclick={() => (showsCommands = !showsCommands)} />
					</div>

					<div class="min-h-0 flex-1">
						{#if showsCommands}
							<div
								class="grid h-full auto-rows-[2.75rem] grid-cols-2 gap-px overflow-y-auto">
								{#each commands as { label, action, disabled } (action)}
									<button
										type="button"
										class="truncate bg-[var(--color-app-surface-hover)] px-3 text-left disabled:opacity-40"
										{disabled}
										onclick={() => runCommand(action)}>
										{label}
									</button>
								{/each}
							</div>
						{:else if takesNotes}
							<div class="flex h-full flex-col">
								<div class="min-h-0 flex-1">
									{@render keyGrid(specialNoteKeys(pt3Mode))}
								</div>
								<PhoneKeyboard controls={noteControls} slides={false} />
							</div>
						{:else}
							<div class="flex h-full flex-col">
								{#if effectHint && cursor && cursor.charOffset > 0}
									<p
										class="shrink-0 truncate px-2 py-1 text-[var(--color-app-text-tertiary)]">
										{effectHint}
									</p>
								{/if}
								<div class="min-h-0 flex-1">{@render keyGrid(keys)}</div>
							</div>
						{/if}
					</div>
				{/if}
			</div>
		{/if}
	</div>
{/if}
