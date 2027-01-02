<script lang="ts">
	import { patternEditingChip } from '../../chips/ay/pt3-pattern-editing';
	import { tableTerm } from '../../chips/ay/pt3-names';
	import {
		channelScopeGroups,
		toggleScopeChannelMute
	} from '../../services/song-session/hardware-channels';
	import type { SongSession } from '../../services/song-session/song-session.svelte';
	import type { Pattern } from '../../models/song';
	import type { AudioService } from '../../services/audio/audio-service';
	import Card from '../Card/Card.svelte';
	import PatternEditor from './PatternEditor.svelte';
	import type { PatternEditorCursor } from './types';
	import PianoRollView from './PianoRollView.svelte';
	import PatternOrder from './PatternOrder.svelte';
	import { TabView } from '../TabView';
	import { TablesView } from '../Tables';
	import { DetailsView } from '../Details';
	import { InstrumentPreview, InstrumentsView } from '../Instruments';
	import type {
		PreviewControls,
		RegisterPreviewControls
	} from '../../chips/base/preview-playground.svelte';
	import { SelectionPalette } from '../SelectionPalette';
	import IconCarbonChip from '~icons/carbon/chip';
	import IconCarbonListBoxes from '~icons/carbon/list-boxes';
	import IconCarbonDataTable from '~icons/carbon/data-table';
	import IconCarbonWaveform from '~icons/carbon/waveform';
	import IconCarbonInformationSquare from '~icons/carbon/information-square';
	import IconCarbonChevronUp from '~icons/carbon/chevron-up';
	import IconCarbonChevronDown from '~icons/carbon/chevron-down';
	import IconCarbonClose from '~icons/carbon/close';
	import { getContext, setContext, tick, untrack } from 'svelte';
	import Input from '../Input/Input.svelte';
	import { playbackStore } from '../../stores/playback.svelte';
	import StatusBar from './StatusBar.svelte';
	import PlaybackToneDebug from './PlaybackToneDebug.svelte';
	import ChannelOscilloscopes from './ChannelOscilloscopes.svelte';
	import { PatternService } from '../../services/pattern/pattern-service';
	import type {
		PatternEditorDirection,
		PatternEditorLanding
	} from '../../services/pattern/pattern-navigation';
	import { settingsStore } from '../../stores/settings.svelte';
	import { editorStateStore } from '../../stores/editor-state.svelte';
	import { projectStore } from '../../stores/project.svelte';
	import { channelMuteStore } from '../../stores/channel-mute.svelte';
	import { keybindingsStore } from '../../stores/keybindings.svelte';
	import { undoRedoStore } from '../../stores/undo-redo.svelte';
	import { ShortcutString } from '../../utils/shortcut-string';
	import { isEditableElement } from '../../utils/shortcut-input-exclusion';
	import { ACTION_REDO, ACTION_TOGGLE_PLAYBACK, ACTION_UNDO } from '../../config/keybindings';
	import {
		getProjectChips,
		resolveInstrumentPreviewChip
	} from '../../services/instrument/instrument-filter';
	import { EmptyState } from '../EmptyState';
	import type { Chip } from '../../chips/types';
	import { chipForCell } from '../../chips/composite/chip';
	import { newSongOptions } from '../../config/app-menu';
	import IconCarbonChevronRight from '~icons/carbon/chevron-right';
	import EmptySongPatternBackdrop from './EmptySongPatternBackdrop.svelte';

	let {
		session,
		patternEditor = $bindable(),
		onaction
	}: {
		session: SongSession;
		patternEditor?: PatternEditor | null;
		onaction?: (data: { action: string; songIndex?: number }) => void;
	} = $props();

	const chipProcessors = $derived(session.chipProcessors);
	const activeEditorIndex = $derived(session.activeSongIndex);
	const orderSongIndex = $derived(session.laneOf(activeEditorIndex));

	let orderListPick = $state(0);
	let songViewContainer: HTMLDivElement;
	let patternEditors: PatternEditor[] = $state([]);
	let pianoRollView: PianoRollView | null = $state(null);
	let tuningTableVersion = $state(0);
	let rightPanelActiveTabId = $state('instruments');
	let isRightPanelExpanded = $state(false);
	let selectedColumn = $state(0);
	let selectedFieldKey = $state<string | null>(null);
	let selectedChannelIndex = $state(-1);
	let instrumentsChipType = $state('');

	$effect(() => {
		if (rightPanelActiveTabId === 'details') {
			isRightPanelExpanded = false;
		}
	});

	$effect(() => {
		if (!isRightPanelExpanded) return;
		function handleKeyDown(e: KeyboardEvent) {
			if (e.key !== 'Escape') return;
			isRightPanelExpanded = false;
			tick().then(() => {
				patternEditor?.focusCanvas?.();
			});
			e.preventDefault();
		}
		window.addEventListener('keydown', handleKeyDown, { capture: true });
		return () => window.removeEventListener('keydown', handleKeyDown, { capture: true });
	});

	$effect(() => {
		const activeEditor = patternEditors[activeEditorIndex];
		if (activeEditor) {
			patternEditor = activeEditor;
		}
	});

	export function resetEditorState(): void {
		for (const editor of patternEditors) {
			editor?.clearSelection();
		}
		selectedColumn = 0;
		selectedFieldKey = null;
		selectedChannelIndex = -1;
		if (projectStore.songs.length === 0) {
			patternEditors = [];
			patternEditor = null;
			return;
		}
		tick().then(() => {
			const firstEditor = patternEditors[0];
			patternEditor = firstEditor ?? null;
			firstEditor?.requestRedraw?.();
		});
	}

	export function toggleExpandPanel(): void {
		if (rightPanelActiveTabId === 'details') return;
		isRightPanelExpanded = !isRightPanelExpanded;
		if (!isRightPanelExpanded) {
			tick().then(() => {
				patternEditor?.focusCanvas?.();
			});
		}
	}

	export function runVisibleEditCommand(action: string): void {
		if (pianoRollActive) {
			pianoRollView?.runEditCommand(action);
			return;
		}
		patternEditor?.runEditorCommand(action);
	}

	function handleEditorCursor(cursor: PatternEditorCursor): void {
		selectedColumn = cursor.column;
		selectedFieldKey = cursor.fieldKey;
		selectedChannelIndex = cursor.channelIndex;
	}

	$effect(() => {
		if (pianoRollActive) return;
		tick().then(() => {
			patternEditors.forEach((editor) => editor?.requestRedraw?.());
		});
	});

	function togglePlaybackFromPiano(): void {
		if (session.playing) session.stop();
		else session.togglePlayback(orderSongIndex);
	}

	let lengthDraft = $state<{ lane: number; patternId: number; value: string } | null>(null);

	const blurredContentClass = $derived(
		isRightPanelExpanded ? 'pointer-events-none opacity-50' : ''
	);
	const pianoRollActive = $derived(
		settingsStore.experimentalFeatures &&
			editorStateStore.editView === 'piano-roll' &&
			projectStore.songs.length > 0
	);

	const patternChips = $derived(
		chipProcessors.map((processor, index) =>
			patternEditingChip(processor.chip, projectStore.songs[index])
		)
	);
	const activeChipProcessor = $derived(chipProcessors[activeEditorIndex]);
	const activeChip = $derived(activeChipProcessor && chipAtCursor(activeChipProcessor.chip));
	const paletteChips = $derived(getProjectChips(chipProcessors));

	function chipAtCursor(chip: Chip): Chip {
		return chipForCell(
			chip,
			selectedChannelIndex,
			projectStore.songs[activeEditorIndex]?.virtualChannelMap
		);
	}

	function wrappedEditorIndex(direction: PatternEditorDirection): number {
		if (direction === 'next') {
			for (let index = 0; index < patternEditors.length; index++) {
				if (patternEditors[index]) return index;
			}
			return -1;
		}
		for (let index = patternEditors.length - 1; index >= 0; index--) {
			if (patternEditors[index]) return index;
		}
		return -1;
	}

	function activateEditor(index: number): void {
		for (let editorIndex = 0; editorIndex < patternEditors.length; editorIndex++) {
			if (editorIndex !== index) {
				patternEditors[editorIndex]?.clearSelection();
			}
		}
		session.activeSongIndex = index;
		const editor = patternEditors[index];
		if (editor) {
			patternEditor = editor;
		}
	}

	function focusAdjacentEditor(
		fromIndex: number,
		direction: PatternEditorDirection,
		landing: PatternEditorLanding,
		wrap = false
	): boolean {
		const step = direction === 'next' ? 1 : -1;
		let targetIndex = fromIndex + step;
		while (
			targetIndex >= 0 &&
			targetIndex < patternEditors.length &&
			!patternEditors[targetIndex]
		) {
			targetIndex += step;
		}
		if (!patternEditors[targetIndex] && wrap) {
			targetIndex = wrappedEditorIndex(direction);
			if (targetIndex === fromIndex) return false;
		}
		const target = patternEditors[targetIndex];
		if (!target) return false;
		target.placeCursor(landing);
		activateEditor(targetIndex);
		target.focusCanvas();
		target.scrollCursorIntoView();
		return true;
	}

	function toggleOscilloscopeChannelMute(flatIndex: number): void {
		toggleScopeChannelMute(chipProcessors, flatIndex);
		patternEditors.forEach((editor) => editor?.requestRedraw?.());
	}

	const previewChip = $derived(
		resolveInstrumentPreviewChip(paletteChips, instrumentsChipType, activeChip)
	);
	const services: { audioService: AudioService } = getContext('container');

	let previewControls = $state.raw<PreviewControls | null>(null);
	let rightPanelEl: HTMLDivElement | null = $state(null);
	setContext<RegisterPreviewControls>('registerPreviewControls', (controls) => {
		previewControls = controls;
	});

	setContext('requestPatternRedraw', () => {
		patternEditors.forEach((editor) => editor?.requestRedraw?.());
	});

	const undoRedoActionIds = new Set([ACTION_UNDO, ACTION_REDO]);
	const previewPlaybackActionIds = new Set([ACTION_TOGGLE_PLAYBACK]);

	function getScopedShortcutAction(
		event: KeyboardEvent,
		container: HTMLElement,
		actionIds: ReadonlySet<string>
	): string | null {
		const shortcut = ShortcutString.fromEvent(event);
		const action = keybindingsStore.getActionForShortcut(shortcut);
		if (!action || !actionIds.has(action)) return null;
		if (!container.contains(document.activeElement)) return null;
		if (isEditableElement(document.activeElement)) return null;
		return action;
	}

	function addScopedShortcutListener(
		container: HTMLElement,
		actionIds: ReadonlySet<string>,
		onAction: (event: KeyboardEvent, action: string, container: HTMLElement) => void
	): () => void {
		function onKeyDownCapture(event: KeyboardEvent) {
			const action = getScopedShortcutAction(event, container, actionIds);
			if (!action) return;
			onAction(event, action, container);
		}
		container.addEventListener('keydown', onKeyDownCapture, { capture: true });
		return () => container.removeEventListener('keydown', onKeyDownCapture, { capture: true });
	}

	$effect(() => {
		if (editorStateStore.selectInstrumentRequest) {
			rightPanelActiveTabId = 'instruments';
		}
	});

	$effect(() => {
		if (editorStateStore.selectTableRequest !== null) {
			rightPanelActiveTabId = 'tables';
		}
	});

	$effect(() => {
		const container = songViewContainer;
		if (!container) return;
		return addScopedShortcutListener(container, undoRedoActionIds, (event, action) => {
			if (playbackStore.isPlaying) return;

			event.preventDefault();
			event.stopPropagation();
			if (action === ACTION_UNDO) {
				undoRedoStore.undo();
			} else {
				undoRedoStore.redo();
			}
		});
	});

	$effect(() => {
		const el = rightPanelEl;
		const controls = previewControls;
		if (!el) return;
		return addScopedShortcutListener(
			el,
			previewPlaybackActionIds,
			(event, _action, container) => {
				if (event.repeat) return;
				if (controls) {
					event.preventDefault();
					event.stopPropagation();
					const active = document.activeElement as HTMLElement | null;
					if (active && active !== container) {
						active.blur?.();
						container.focus();
					}
					controls.togglePlaying();
				}
			}
		);
	});

	function handleMakeUnique(index: number): void {
		const beforePatterns = projectStore.patterns.map((songPatterns) => [...songPatterns]);
		const beforePatternOrder = [...projectStore.patternOrder];
		const result = PatternService.makePatternUniqueMultiChip(
			projectStore.patterns,
			projectStore.patternOrder,
			index,
			(i) => chipProcessors[i]?.chip?.schema
		);
		if (!result) return;
		result.updatedPatterns.forEach((newPatterns, i) => {
			projectStore.updatePatterns(i, newPatterns);
		});
		projectStore.patternOrder = result.newPatternOrder;
		projectStore.recordHistory(
			{
				type: 'patternOrder.makeUnique',
				label: `Make pattern ${beforePatternOrder[index]} unique`,
				affectedDomains: ['patterns', 'patternOrder']
			},
			[
				...projectStore.diffPatterns(beforePatterns),
				projectStore.createSetDiff(
					['patternOrder'],
					beforePatternOrder,
					projectStore.patternOrder
				)
			]
		);
		if (index === session.orderIndex(0)) {
			session.setRow(index, 0);
		}
		patternEditors.forEach((editor) => editor?.requestRedraw?.());
	}

	const rightPanelTabs = $derived([
		{ id: 'instruments', label: 'Instruments', icon: IconCarbonWaveform },
		{ id: 'tables', label: `${tableTerm(projectStore.pt3Mode)}s`, icon: IconCarbonDataTable },
		{ id: 'details', label: 'Details', icon: IconCarbonInformationSquare }
	]);

	function lanePatternId(lane: number): number {
		return projectStore.orderForSong(lane).patternOrder[session.orderIndex(lane)];
	}

	function lanePatternLength(lane: number): number | null {
		const patternId = lanePatternId(lane);
		return projectStore.patterns[lane]?.find(({ id }) => id === patternId)?.length ?? null;
	}

	function laneLengthDraft(lane: number): string | null {
		return lengthDraft?.lane === lane && lengthDraft.patternId === lanePatternId(lane)
			? lengthDraft.value
			: null;
	}

	function removeSongTitle(index: number): string {
		return projectStore.hasSongBanks ? `Remove AY ${index + 1}` : 'Remove chip';
	}

	function patternLengthText(lane: number): string {
		return laneLengthDraft(lane) ?? lanePatternLength(lane)?.toString() ?? '';
	}

	function editPatternLength(lane: number, value: string): void {
		lengthDraft = { lane, patternId: lanePatternId(lane), value };
	}

	function resizeLanePattern(lane: number, length: number): void {
		const patternId = lanePatternId(lane);
		const beforePatterns = projectStore.patterns.map((songPatterns) => [...songPatterns]);
		let changed = false;
		for (let j = 0; j < projectStore.patterns.length; j++) {
			if (projectStore.independentOrders && j !== lane) continue;
			const songPatterns = projectStore.patterns[j];
			const pattern = songPatterns.find((p) => p.id === patternId);
			if (!pattern || pattern.length === length) continue;
			const schema = chipProcessors[j]?.chip.schema;
			if (!schema) continue;
			const resized = PatternService.resizePattern(pattern, length, schema);
			changed = true;
			projectStore.updatePatterns(
				j,
				PatternService.updatePatternInArray(songPatterns, resized)
			);
		}
		if (changed) {
			projectStore.recordHistory(
				{
					type: 'pattern.resize',
					label: `Resize pattern ${patternId}`,
					affectedDomains: ['patterns']
				},
				projectStore.diffPatterns(beforePatterns)
			);
		}
		if (session.row(lane) >= length) {
			session.setRow(lane, Math.max(0, length - 1));
		}
		patternEditors.forEach((editor) => editor?.requestRedraw?.());
	}

	function commitPatternLength(lane: number): void {
		const draft = laneLengthDraft(lane);
		if (lengthDraft?.lane === lane) lengthDraft = null;
		if (draft === null) return;
		const length = parseInt(draft, 10);
		if (length >= 1 && length <= 256) resizeLanePattern(lane, length);
	}

	function stepPatternLength(lane: number, delta: number): void {
		const length = parseInt(patternLengthText(lane), 10) + delta;
		if (!(length >= 1 && length <= 256)) return;
		lengthDraft = null;
		resizeLanePattern(lane, length);
	}
</script>

<div bind:this={songViewContainer} class="relative flex h-full flex-col overflow-hidden">
	<div class="flex flex-1 overflow-hidden">
		<div class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
			<div
				class="relative flex min-h-0 min-w-0 flex-1 flex-nowrap overflow-x-auto overflow-y-hidden overscroll-x-none"
				data-song-pattern-scroll>
				<div
					class="sticky left-0 z-20 h-full shrink-0 bg-[var(--color-app-surface-secondary)] transition-all duration-300 {blurredContentClass}">
					<Card
						title="Order"
						fullHeight={true}
						icon={IconCarbonListBoxes}
						class="overflow-hidden p-0">
						<div
							class={[
								'flex h-full',
								projectStore.independentOrders &&
									'border-pattern-empty focus-within:border-pattern-text focus-within:border-opacity-50 border transition-colors duration-150'
							]}>
							{#each session.lanes as lane (`${lane}-${session.lanes.length}`)}
								<div class="flex h-full flex-col">
									{#if projectStore.independentOrders}
										<button
											type="button"
											class={[
												'h-6 w-8 shrink-0 cursor-pointer border-b-2 text-center text-[10px] transition-colors',
												lane === 0 && 'ml-3',
												orderSongIndex === lane
													? 'border-[var(--color-app-primary)] text-[var(--color-app-text-primary)]'
													: 'border-transparent text-[var(--color-app-text-muted)] hover:text-[var(--color-app-text-primary)]'
											]}
											title="Edit AY {lane + 1}"
											aria-pressed={orderSongIndex === lane}
											onclick={() => activateEditor(lane)}
											>AY {lane + 1}</button>
									{/if}
									<div class="min-h-0 flex-1">
										<PatternOrder
											songIndex={lane}
											laneCount={session.lanes.length}
											isActive={orderSongIndex === lane}
											onActivate={projectStore.independentOrders
												? () => activateEditor(lane)
												: undefined}
											bind:currentPatternOrderIndex={
												() => session.orderIndex(lane),
												(position) => session.setOrderIndex(lane, position)
											}
											bind:selectedRow={
												() => session.row(lane), (row) => session.setRow(lane, row)
											}
											onMakeUnique={projectStore.independentOrders
												? undefined
												: handleMakeUnique}
											onPatternOrderEdited={async () => {
												await tick();
												patternEditors.forEach((e) => e?.requestRedraw?.());
											}}
											onPatternSelect={(index, immediate) => {
												if (orderSongIndex === lane) orderListPick += 1;
												session.jumpToOrder(lane, index, immediate);
											}} />
									</div>
								</div>
							{/each}
						</div>
					</Card>
				</div>
				<div
					class="relative flex min-h-0 flex-1 flex-col overflow-hidden transition-all duration-300 {pianoRollActive
						? 'min-w-0'
						: 'min-w-max'} {blurredContentClass}">
					{#if pianoRollActive}
						<div class="flex min-h-0 min-w-0 flex-1 flex-col">
							<PianoRollView
								bind:this={pianoRollView}
								{chipProcessors}
								{orderListPick}
								patternLength={patternLengthText(orderSongIndex)}
								onpatternlengthinput={(value) =>
									editPatternLength(orderSongIndex, value)}
								onpatternlengthcommit={() => commitPatternLength(orderSongIndex)}
								bind:currentPatternOrderIndex={
									() => session.orderIndex(orderSongIndex),
									(position) => session.setOrderIndex(orderSongIndex, position)
								}
								bind:selectedRow={
									() => session.row(orderSongIndex),
									(row) => session.setRow(orderSongIndex, row)
								}
								onchannelchange={(songIndex, channelIndex, fieldKey) => {
									activateEditor(songIndex);
									selectedChannelIndex = channelIndex;
									selectedFieldKey = fieldKey;
								}}
								ontoggleplayback={togglePlaybackFromPiano}
								onseekplayback={(orderIndex, row) =>
									session.playFromPosition(orderIndex, row, orderSongIndex)} />
						</div>
					{/if}
					<div
						class={pianoRollActive
							? 'hidden'
							: 'flex min-h-0 min-w-0 flex-1 flex-nowrap justify-center px-8'}>
						{#if projectStore.songs.length === 0}
							<div
								class="relative flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden">
								<EmptySongPatternBackdrop />
								<div
									class="pointer-events-none absolute inset-0 bg-[var(--color-app-surface-secondary)]/50">
								</div>
								<div
									class="pointer-events-auto relative z-10 flex items-center justify-center p-8">
									<EmptyState
										icon={IconCarbonChip}
										title="No chips yet"
										message="Add a chip to start tracking."
										class="w-full max-w-sm gap-3 border-[var(--color-app-border)] bg-[var(--color-app-surface)]/90 px-8 py-10 shadow-lg backdrop-blur-sm">
										<div class="flex flex-col gap-2">
											{#each newSongOptions as option (option.action)}
												<button
													type="button"
													class="group flex w-full cursor-pointer items-center gap-3 rounded-sm border border-[var(--color-app-border)] bg-[var(--color-app-surface)] px-3 py-2.5 text-left text-[var(--color-app-text-secondary)] transition-colors hover:border-[var(--color-app-border-hover)] hover:bg-[var(--color-app-surface-hover)]"
													onclick={() =>
														onaction?.({ action: option.action })}>
													<span
														class="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-[var(--color-app-surface-secondary)]">
														<IconCarbonChip
															class="h-3.5 w-3.5 text-[var(--color-app-text-muted)]" />
													</span>
													<span class="min-w-0 flex-1">
														<span
															class="block text-xs font-medium text-[var(--color-app-text-primary)]">
															{option.label}
														</span>
														<span
															class="mt-0.5 block text-[10px] text-[var(--color-app-text-tertiary)]">
															{option.examples}
														</span>
													</span>
													<IconCarbonChevronRight
														class="h-3.5 w-3.5 shrink-0 text-[var(--color-app-text-muted)] opacity-60 transition-transform group-hover:translate-x-0.5" />
												</button>
											{/each}
										</div>
									</EmptyState>
								</div>
							</div>
						{:else}
							{#each projectStore.songs as song, i (song)}
								{@const chipProcessor = chipProcessors[i]}
								{@const patternChip = patternChips[i]}
								{#if chipProcessor && patternChip}
									<Card
										title={projectStore.pt3Mode
											? projectStore.songs.length > 1
												? `PT3 TurboSound · AY ${i + 1}`
												: 'AY .pt3 Module'
											: `${chipProcessor.chip.name} - (${i + 1})`}
										fullHeight={true}
										icon={IconCarbonChip}
										class="flex shrink-0 flex-col p-0">
										{#snippet headerContent()}
											<div class="flex items-center gap-1">
												<div
													class="flex items-center rounded border border-[var(--color-app-border)] bg-[var(--color-app-surface)] {playbackStore.isPlaying
														? 'opacity-50'
														: ''}">
													<Input
														value={patternLengthText(session.laneOf(i))}
														id="pattern-length-input-{i}"
														type="number"
														min="1"
														max="256"
														step="1"
														disabled={playbackStore.isPlaying}
														class="h-5 w-10 border-0 bg-transparent px-1 py-0 text-center font-mono text-xs leading-none focus:ring-0 disabled:cursor-not-allowed"
														onfocus={() => {
															if (!playbackStore.isPlaying) {
																activateEditor(i);
															}
														}}
														oninput={(e) => {
															if (!playbackStore.isPlaying) {
																editPatternLength(
																	session.laneOf(i),
																	(e.target as HTMLInputElement)
																		.value
																);
															}
														}}
														onblur={() => {
															if (!playbackStore.isPlaying) {
																commitPatternLength(session.laneOf(i));
															}
														}}
														onkeydown={(e: KeyboardEvent) => {
															if (playbackStore.isPlaying) {
																e.preventDefault();
																return;
															}
															if (e.key === 'Enter') {
																e.preventDefault();
																commitPatternLength(session.laneOf(i));
																(
																	e.target as HTMLInputElement
																)?.blur();
															}
														}} />
													<div
														class="flex flex-col border-l border-[var(--color-app-border)]">
														<button
															type="button"
															disabled={playbackStore.isPlaying}
															class="flex h-2.5 w-3.5 cursor-pointer items-center justify-center border-b border-[var(--color-app-border)] transition-colors hover:bg-[var(--color-app-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
															onclick={() => {
																if (!playbackStore.isPlaying) {
																	activateEditor(i);
																	stepPatternLength(
																		session.laneOf(i),
																		1
																	);
																}
															}}
															title="Increment pattern length">
															<IconCarbonChevronUp
																class="h-2 w-2 text-[var(--color-app-text-muted)]" />
														</button>
														<button
															type="button"
															disabled={playbackStore.isPlaying}
															class="flex h-2.5 w-3.5 cursor-pointer items-center justify-center transition-colors hover:bg-[var(--color-app-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
															onclick={() => {
																if (!playbackStore.isPlaying) {
																	activateEditor(i);
																	stepPatternLength(
																		session.laneOf(i),
																		-1
																	);
																}
															}}
															title="Decrement pattern length">
															<IconCarbonChevronDown
																class="h-2 w-2 text-[var(--color-app-text-muted)]" />
														</button>
													</div>
												</div>
												<button
													type="button"
													disabled={playbackStore.isPlaying}
													class="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded text-[var(--color-pattern-note-off)] transition-colors hover:bg-[var(--color-app-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
													title={removeSongTitle(i)}
													onclick={() =>
														onaction?.({
															action: 'remove-song',
															songIndex: i
														})}>
													<IconCarbonClose class="h-3.5 w-3.5" />
												</button>
											</div>
										{/snippet}
										<div class="flex flex-1 flex-col overflow-hidden">
											{#key `${i}-${chipProcessor.chip.type}-${patternChip.schema.globalTemplate}-${patternChip.schema.globalFields?.envelopeValue?.length}`}
												<PatternEditor
													{session}
													bind:this={patternEditors[i]}
													songIndex={i}
													bind:currentPatternOrderIndex={
														() => session.orderIndex(i),
														(position) => session.setOrderIndex(i, position)
													}
													bind:selectedColumn={
														() => session.column(i),
														(column) => session.setColumn(i, column)
													}
													bind:selectedRow={
														() => session.row(i), (row) => session.setRow(i, row)
													}
													isActive={activeEditorIndex === i}
													onCursorChange={activeEditorIndex === i
														? handleEditorCursor
														: undefined}
													onfocus={() => {
														activateEditor(i);
													}}
													onLeaveEditor={(direction, landing, wrap) =>
														focusAdjacentEditor(
															i,
															direction,
															landing,
															wrap
														)}
													canFocusOnHover={() =>
														!patternEditors.some(
															(e) =>
																e?.getCanvas?.() ===
																document.activeElement
														)}
													{onaction}
													{tuningTableVersion}
													chip={patternChip}
													{chipProcessor}
													onChannelMutesChanged={() => {
														patternEditors.forEach((editor) =>
															editor?.requestRedraw?.()
														);
													}} />
											{/key}
										</div>
									</Card>
								{/if}
							{/each}
						{/if}
					</div>
					{#if settingsStore.debugMode}
						<PlaybackToneDebug {chipProcessors} />
					{/if}
				</div>
				{#if isRightPanelExpanded}
					<button
						type="button"
						class="absolute inset-0 z-10 cursor-pointer border-0 bg-transparent p-0"
						onclick={() => (isRightPanelExpanded = false)}
						aria-label="Collapse panel"></button>
				{/if}
			</div>
		</div>
		<SelectionPalette chip={previewChip} chips={paletteChips} chipType={instrumentsChipType} />
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
		<div
			bind:this={rightPanelEl}
			role="region"
			aria-label={`Instruments and ${tableTerm(projectStore.pt3Mode).toLowerCase()}s`}
			tabindex={0}
			class="relative z-10 flex h-full shrink-0 flex-col border-l border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] transition-all duration-300 outline-none focus:outline-none {isRightPanelExpanded
				? 'w-[1200px]'
				: 'w-[32rem]'}"
			onmousedown={(e: MouseEvent) => {
				const target = e.target as HTMLElement;
				if (
					!target.closest('input, textarea, button, select, [contenteditable="true"], a')
				) {
					rightPanelEl?.focus();
				}
			}}>
			<div class="min-h-0 flex-1 overflow-hidden">
				<TabView tabs={rightPanelTabs} bind:activeTabId={rightPanelActiveTabId}>
					{#snippet children(tabId)}
						{#if tabId === 'tables'}
							<TablesView
								bind:isExpanded={isRightPanelExpanded}
								{activeEditorIndex}
								onSelectSong={activateEditor} />
						{:else if tabId === 'instruments'}
							<InstrumentsView
								bind:isExpanded={isRightPanelExpanded}
								bind:selectedChipType={instrumentsChipType}
								{chipProcessors}
								{activeEditorIndex}
								onSelectSong={activateEditor}
								syncChipType={activeChip?.type} />
						{:else if tabId === 'details'}
							<DetailsView
								onChipSettingsApplied={() => {
									tuningTableVersion++;
								}} />
						{/if}
					{/snippet}
				</TabView>
			</div>
			{#if projectStore.songs.length > 0 && activeEditorIndex < projectStore.songs.length}
				<div class="flex shrink-0 flex-col border-t border-[var(--color-app-border)]/50">
					{#if settingsStore.showInstrumentPreview && previewChip}
						<InstrumentPreview
							chip={previewChip}
							{chipProcessors}
							songIndex={activeEditorIndex}
							channelIndex={selectedChannelIndex}
							{tuningTableVersion} />
					{/if}
					{#if settingsStore.showOscilloscopes}
						<div class="border-t border-[var(--color-app-border)]/50">
							<ChannelOscilloscopes
								groups={channelScopeGroups(chipProcessors)}
								onChannelClick={toggleOscilloscopeChannelMute} />
						</div>
					{/if}
				</div>
			{/if}
		</div>
	</div>
	{#if projectStore.songs.length > 0 && activeEditorIndex < projectStore.songs.length && activeChipProcessor}
		<StatusBar
			songIndex={activeEditorIndex}
			selectedRow={session.row(orderSongIndex)}
			{selectedFieldKey}
			{selectedChannelIndex}
			currentPatternOrderIndex={session.orderIndex(orderSongIndex)}
			chip={chipAtCursor(patternChips[activeEditorIndex] ?? activeChipProcessor.chip)} />
	{/if}
</div>
