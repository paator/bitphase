<script lang="ts">
	import { patternEditingChip } from '../../chips/ay/pt3-pattern-editing';
	import {
		SequenceClock,
		alignSequencePosition,
		type SequencePosition
	} from '../../services/playback/sequence-clock';
	import { tableTerm } from '../../chips/ay/pt3-names';
	import { itemsForSong } from '../../utils/song-bank';
	import { LaneFollower } from '../../services/playback/lane-follower';
	import type { LanePosition } from './types';
	import { schemaForChip } from '../../chips/chip-schemas';
	import type { Pattern } from '../../models/song';
	import type { ChipProcessor } from '../../chips/base/processor';
	import type { AudioService } from '../../services/audio/audio-service';
	import Card from '../Card/Card.svelte';
	import PatternEditor from './PatternEditor.svelte';
	import PianoRollView from './PianoRollView.svelte';
	import PatternOrder from './PatternOrder.svelte';
	import { TabView } from '../TabView';
	import { TablesView } from '../Tables';
	import { DetailsView } from '../Details';
	import { InstrumentsView } from '../Instruments';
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
		filterInstrumentsForChip,
		getOrderedProjectChipTypes,
		resolveInstrumentPreviewChip
	} from '../../services/instrument/instrument-filter';
	import { EmptyState } from '../EmptyState';
	import { newSongOptions } from '../../config/app-menu';
	import IconCarbonChevronRight from '~icons/carbon/chevron-right';
	import EmptySongPatternBackdrop from './EmptySongPatternBackdrop.svelte';
	import { getVirtualIndicesForHardwareChannel } from '../../models/virtual-channels';
	import { findLastSpeedCommand } from '../../services/audio/playback-speed';
	import {
		buildSongCarryOptions,
		transportPlayFromPosition,
		transportTogglePlayback,
		type SongTransportTarget
	} from '../../services/audio/song-transport';

	let {
		chipProcessors,
		patternEditor = $bindable(),
		activeEditorIndex = $bindable(0),
		onaction
	}: {
		chipProcessors: ChipProcessor[];
		patternEditor?: PatternEditor | null;
		activeEditorIndex?: number;
		onaction?: (data: { action: string; songIndex?: number }) => void;
	} = $props();

	let sharedPatternOrderIndex = $state(0);
	let laneOrderIndices = $state<number[]>([]);
	let laneRows = $state<number[]>([]);
	const orderSongIndex = $derived(projectStore.independentOrders ? activeEditorIndex : 0);
	const orderLanes = $derived(
		projectStore.independentOrders ? projectStore.songs.map((_, index) => index) : [0]
	);

	function getOrderIndex(index: number): number {
		if (!projectStore.independentOrders) return sharedPatternOrderIndex;
		return clampPatternOrderIndex(
			laneOrderIndices[index] ?? 0,
			projectStore.orderForSong(index).patternOrder.length
		);
	}

	function setOrderIndex(index: number, position: number): void {
		if (projectStore.independentOrders) laneOrderIndices[index] = position;
		else sharedPatternOrderIndex = position;
	}

	function getRow(index: number): number {
		return projectStore.independentOrders ? (laneRows[index] ?? 0) : sharedSelectedRow;
	}

	function setRow(index: number, row: number): void {
		if (projectStore.independentOrders) laneRows[index] = row;
		else sharedSelectedRow = row;
	}

	function laneClock(index: number): SequenceClock {
		return new SequenceClock(
			projectStore.patterns[index] ?? [],
			projectStore.orderForSong(index)
		);
	}

	function getLaneStart(index: number, origin: LanePosition): SequencePosition {
		return alignSequencePosition(laneClock(origin.songIndex), laneClock(index), origin);
	}

	function followLanesFrom(origin: LanePosition): void {
		patternEditors.forEach((editor, index) => {
			if (index === origin.songIndex || !projectStore.songs[index]) return;
			const { orderIndex, row } = getLaneStart(index, origin);
			editor?.armPlaybackFollow(orderIndex, row);
		});
	}

	$effect.pre(() => {
		projectStore.activeSongIndex = activeEditorIndex;
	});

	const laneFollower = new LaneFollower();

	$effect(() => {
		if (!projectStore.independentOrders) return;
		const positions = orderLanes.map((lane) => ({
			orderIndex: getOrderIndex(lane),
			row: getRow(lane)
		}));
		if (playbackStore.isPlaying) {
			laneFollower.remember(positions);
			return;
		}
		const leader = activeEditorIndex;
		untrack(() => {
			const aligned = laneFollower.follow(leader, positions, (lane, origin) =>
				getLaneStart(lane, { songIndex: leader, ...origin })
			);
			aligned.forEach(({ orderIndex, row }, lane) => {
				if (positions[lane].orderIndex !== orderIndex) setOrderIndex(lane, orderIndex);
				if (positions[lane].row !== row) setRow(lane, row);
			});
		});
	});

	let orderListPick = $state(0);
	let sharedSelectedRow = $state(0);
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

	function clampPatternOrderIndex(index: number, patternOrderLength: number): number {
		if (patternOrderLength <= 0) return 0;
		return Math.min(Math.max(index, 0), patternOrderLength - 1);
	}

	$effect(() => {
		const clampedIndex = clampPatternOrderIndex(
			sharedPatternOrderIndex,
			projectStore.patternOrder.length
		);
		if (sharedPatternOrderIndex !== clampedIndex) {
			sharedPatternOrderIndex = clampedIndex;
		}
	});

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
		activeEditorIndex = 0;
		sharedPatternOrderIndex = 0;
		sharedSelectedRow = 0;
		laneOrderIndices = [];
		laneRows = [];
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
			firstEditor?.resetToBeginning?.();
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

	function handleEditorCursor(cursor: {
		column: number;
		fieldKey: string | null;
		channelIndex: number;
	}): void {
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

	function findOrCreateMasterPattern(patternId: number) {
		const song = projectStore.songs[0];
		const songPatterns = projectStore.patterns[0] ?? [];
		const schema = chipProcessors[0]?.chip.schema;
		if (!song || !schema) return songPatterns.find((pattern) => pattern.id === patternId);
		const found = PatternService.findOrCreatePattern(
			songPatterns,
			patternId,
			song.getSchema() ?? schema,
			song.getEffectiveChannelLabels(),
			song.defaultPatternLength ?? projectStore.getDefaultPatternLength()
		);
		if (found.newPatterns !== songPatterns) {
			projectStore.updatePatterns(0, found.newPatterns);
		}
		return found.pattern;
	}

	function masterTransportTarget(): SongTransportTarget | null {
		const editor = patternEditors[0];
		const processor = chipProcessors[0];
		if (!editor || !processor) return null;
		const chipProcessorsNow = chipProcessors;
		return {
			get audioReady() {
				return processor.isAudioNodeAvailable();
			},
			get hasPattern() {
				const patternId = projectStore.patternOrder[sharedPatternOrderIndex];
				if (patternId === undefined) return false;
				return (projectStore.patterns[0] ?? []).some((pattern) => pattern.id === patternId);
			},
			get playing() {
				return services.audioService.playing;
			},
			get orderIndex() {
				return sharedPatternOrderIndex;
			},
			get row() {
				return sharedSelectedRow;
			},
			stop: () => services.audioService.stop(),
			playFromRow: (row, orderIndex, getSpeed, options) =>
				services.audioService.playFromRow(row, orderIndex, getSpeed, options),
			initPlayback: () => initAllChipsForPlayback(),
			initPlayPattern: () => initAllChipsForPlayPattern(),
			getSpeedForChip,
			getSpeedForPlayPattern,
			fallbackSpeed: () => projectStore.getInitialSpeed(),
			buildCarry: (orderIndex, startRow) => {
				const singleChip = chipProcessorsNow.length <= 1;
				return buildSongCarryOptions({
					patternsBySong: projectStore.patterns,
					patternOrder: projectStore.patternOrder,
					tables: projectStore.tables,
					orderIndex,
					startRow,
					focusChipIndex: 0,
					chips: singleChip
						? [
								{
									schema: patternEditingChip(
										processor.chip,
										projectStore.songs[0]
									).schema,
									virtualChannelMap:
										projectStore.songs[0]?.virtualChannelMap ?? {},
									patternById: findOrCreateMasterPattern
								}
							]
						: chipProcessorsNow.map((chipProcessor, index) => ({
								schema: patternEditingChip(
									chipProcessor.chip,
									projectStore.songs[index]
								).schema,
								virtualChannelMap:
									projectStore.songs[index]?.virtualChannelMap ?? {},
								patternById: (patternId: number) =>
									(projectStore.patterns[index] ?? []).find(
										(pattern) => pattern.id === patternId
									)
							}))
				});
			},
			follow: {
				armAt: (orderIndex, row) => editor.armPlaybackFollow(orderIndex, row),
				discardPending: () => editor.discardPlaybackPending(),
				cancelSeek: () => editor.cancelPlaybackSeek(),
				clearGate: () => editor.clearPlaybackGate()
			},
			playPatternBacktrackOrderIndex: () => 0,
			markPlaying: () => {}
		};
	}

	function togglePlaybackFromPiano(): void {
		if (projectStore.independentOrders && !services.audioService.playing) {
			patternEditors[activeEditorIndex]?.togglePlayback();
			return;
		}
		if (services.audioService.playing) {
			services.audioService.stop();
			return;
		}
		const target = masterTransportTarget();
		if (target) transportTogglePlayback(target);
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
	const paletteChips = $derived.by(() => {
		const byType = new Map(
			chipProcessors.map((processor) => [processor.chip.type, processor.chip])
		);
		return getOrderedProjectChipTypes(chipProcessors)
			.map((type) => byType.get(type))
			.filter((chip) => chip != null);
	});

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
		activeEditorIndex = index;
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

	function getHardwareChannelLabels(chipIndex: number): string[] {
		return (
			projectStore.songs[chipIndex]?.getSchema()?.channelLabels ??
			chipProcessors[chipIndex]?.chip.schema.channelLabels ??
			schemaForChip(projectStore.songs[chipIndex]?.chipType).channelLabels
		);
	}

	function oscilloscopeChannelLabel(label: string): string {
		const parts = label.split(' ');
		if (parts.length === 2 && /^\d+$/.test(parts[1] ?? '')) {
			return `${parts[0]?.[0] ?? ''}${parts[1]}`;
		}
		if (label.length <= 4) return label;
		return label.slice(0, 3);
	}

	function oscilloscopeChipNumber(songIndex: number): number | null {
		const type = chipProcessors[songIndex]?.chip.type;
		if (!type) return null;
		const count = chipProcessors.filter((processor) => processor.chip.type === type).length;
		if (count < 2) return null;
		return songIndex + 1;
	}

	function getVirtualIndicesForOscilloscopeChannel(chipIndex: number, hwIndex: number): number[] {
		return getVirtualIndicesForHardwareChannel(
			hwIndex,
			getHardwareChannelLabels(chipIndex),
			projectStore.songs[chipIndex]?.virtualChannelMap ?? {}
		);
	}

	function isHardwareChannelMuted(chipIndex: number, hwIndex: number): boolean {
		return channelMuteStore.areChannelsMuted(
			chipIndex,
			getVirtualIndicesForOscilloscopeChannel(chipIndex, hwIndex)
		);
	}

	function toggleOscilloscopeChannelMute(flatIndex: number): void {
		let remaining = flatIndex;
		for (let chipIndex = 0; chipIndex < chipProcessors.length; chipIndex++) {
			const labels = getHardwareChannelLabels(chipIndex);
			if (remaining < labels.length) {
				const virtualIndices = getVirtualIndicesForOscilloscopeChannel(
					chipIndex,
					remaining
				);
				const muted = !channelMuteStore.areChannelsMuted(chipIndex, virtualIndices);
				channelMuteStore.setChannelsMuted(chipIndex, virtualIndices, muted);
				const processor = chipProcessors[chipIndex];
				for (const virtualIndex of virtualIndices) {
					processor?.setChannelMute(virtualIndex, muted);
				}
				patternEditors.forEach((editor) => editor?.requestRedraw?.());
				return;
			}
			remaining -= labels.length;
		}
	}
	const previewChip = $derived(
		resolveInstrumentPreviewChip(
			chipProcessors.map((processor) => processor.chip),
			instrumentsChipType,
			activeChipProcessor?.chip
		)
	);
	const previewRowRequest = $derived.by(() => {
		const chip = previewChip;
		const loader = chip?.loadPreviewRow;
		if (!chip || !loader) return null;
		return { type: chip.type, chip, promise: loader() };
	});
	const previewChannelLabels = $derived.by(() => {
		const chip = previewChip;
		const activeChip = activeChipProcessor?.chip;
		if (!chip || !activeChip || chip.type !== activeChip.type) return undefined;
		const labels = projectStore.songs[activeEditorIndex]?.getEffectiveChannelLabels();
		return labels && labels.length > 0 ? labels : undefined;
	});
	const previewChannelIndex = $derived.by(() => {
		const labels = previewChannelLabels;
		if (!labels || selectedChannelIndex < 0) return 0;
		return Math.min(selectedChannelIndex, labels.length - 1);
	});
	const previewInstrumentId = $derived.by(() => {
		const chipType = previewChip?.type;
		if (!chipType) return '';
		const chipInstruments = filterInstrumentsForChip(projectStore.bankInstruments, chipType);
		const selectedId = editorStateStore.getCurrentInstrument(chipType);
		if (selectedId && chipInstruments.some((instrument) => instrument.id === selectedId)) {
			return selectedId;
		}
		return chipInstruments[0]?.id ?? '';
	});
	const previewTuningTable = $derived.by(() => {
		void tuningTableVersion;
		const chipType = previewChip?.type;
		if (!chipType) return [];
		const songIndex = chipProcessors.findIndex((processor) => processor.chip.type === chipType);
		if (songIndex >= 0) {
			return projectStore.songs[songIndex]?.tuningTable ?? [];
		}
		return projectStore.songs[activeEditorIndex]?.tuningTable ?? [];
	});

	const services: { audioService: AudioService } = getContext('container');

	let previewSpaceHandler = $state<(() => void) | null>(null);
	let rightPanelEl: HTMLDivElement | null = $state(null);
	setContext('registerPreviewSpaceHandler', (fn: (() => void) | null) => {
		previewSpaceHandler = fn;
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
		const handler = previewSpaceHandler;
		if (!el) return;
		return addScopedShortcutListener(
			el,
			previewPlaybackActionIds,
			(event, _action, container) => {
				if (event.repeat) return;
				if (handler) {
					event.preventDefault();
					event.stopPropagation();
					const active = document.activeElement as HTMLElement | null;
					if (active && active !== container) {
						active.blur?.();
						container.focus();
					}
					handler();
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
		if (index === sharedPatternOrderIndex) {
			sharedSelectedRow = 0;
		}
		patternEditors.forEach((editor) => editor?.requestRedraw?.());
	}

	function resolveSpeedAt(orderIndex: number, row: number): number | null {
		if (projectStore.songs.length === 0) return null;
		const lastSpeed = findLastSpeedCommand(
			projectStore.patterns,
			projectStore.patternOrder,
			orderIndex,
			row,
			projectStore.tables
		);
		return lastSpeed?.speed ?? projectStore.getInitialSpeed();
	}

	function getSpeedForChip(_chipIndex: number): number | null {
		return resolveSpeedAt(sharedPatternOrderIndex, sharedSelectedRow);
	}

	function initAllChips(playPattern: boolean) {
		if (projectStore.independentOrders) {
			initIndependentChips();
			return;
		}
		const patternId = projectStore.patternOrder[sharedPatternOrderIndex];
		const patternOrderIndexForInit = playPattern ? 0 : sharedPatternOrderIndex;

		if (playPattern) {
			services.audioService.setPlayPatternRestoreOrder(
				[...projectStore.patternOrder],
				patternId,
				projectStore.loopPointId
			);
			services.audioService.updateOrder([patternId], 0);
		}

		chipProcessors.forEach((chipProcessor, index) => {
			const song = projectStore.songs[index];
			const songPatterns = projectStore.patterns[index];
			if (!song || !songPatterns) return;

			const hwLabels = getHardwareChannelLabels(index);
			chipProcessor.sendVirtualChannelConfig(
				song.virtualChannelMap ?? {},
				hwLabels.length,
				song.virtualChannelRoles ?? {}
			);

			chipProcessor.sendInitTables(itemsForSong(projectStore.tables, index));

			chipProcessor.sendInitTuningTable(song.tuningTable);
			chipProcessor.sendInitInstruments(
				filterInstrumentsForChip(projectStore.instruments, chipProcessor.chip.type, index)
			);

			const currentPattern = songPatterns.find((p) => p.id === patternId);
			if (!currentPattern) return;

			chipProcessor.sendInitPattern(currentPattern, patternOrderIndexForInit);
		});

		if (!playPattern) {
			services.audioService.updateOrder(projectStore.patternOrder, projectStore.loopPointId);
		}
	}

	function initIndependentChips() {
		chipProcessors.forEach((processor, index) => {
			const song = projectStore.songs[index];
			if (!song) return;
			const { patternOrder, loopPointId } = projectStore.orderForSong(index);
			const orderIndex = getOrderIndex(index);
			processor.updateOrder([...patternOrder], loopPointId, true);
			processor.sendVirtualChannelConfig(
				song.virtualChannelMap,
				getHardwareChannelLabels(index).length,
				song.virtualChannelRoles
			);
			processor.sendInitTables(itemsForSong(projectStore.tables, index));
			processor.sendInitTuningTable(song.tuningTable);
			processor.sendInitInstruments(
				filterInstrumentsForChip(projectStore.instruments, processor.chip.type, index)
			);
			const pattern = projectStore.patterns[index]?.find(
				(item) => item.id === patternOrder[orderIndex]
			);
			if (pattern) processor.sendInitPattern(pattern, orderIndex);
		});
	}

	$effect(() => {
		const independent = projectStore.independentOrders;
		const orders = chipProcessors.map((_, index) => projectStore.orderForSong(index));
		if (services.audioService.getPlayPatternId() !== null) return;
		chipProcessors.forEach((processor, index) => {
			const order = orders[index];
			processor.updateOrder([...order.patternOrder], order.loopPointId, independent);
		});
	});

	function initAllChipsForPlayback() {
		initAllChips(false);
	}

	function initAllChipsForPlayPattern() {
		initAllChips(true);
	}

	function getSpeedForPlayPattern(_chipIndex: number): number | null {
		return resolveSpeedAt(sharedPatternOrderIndex, 0);
	}

	const rightPanelTabs = $derived([
		{ id: 'instruments', label: 'Instruments', icon: IconCarbonWaveform },
		{ id: 'tables', label: `${tableTerm(projectStore.pt3Mode)}s`, icon: IconCarbonDataTable },
		{ id: 'details', label: 'Details', icon: IconCarbonInformationSquare }
	]);

	function orderLaneOf(index: number): number {
		return projectStore.independentOrders ? index : 0;
	}

	function lanePatternId(lane: number): number {
		return projectStore.orderForSong(lane).patternOrder[getOrderIndex(lane)];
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

	function patternLengthText(lane: number): string {
		return laneLengthDraft(lane) ?? lanePatternLength(lane)?.toString() ?? '';
	}

	function editPatternLength(lane: number, value: string): void {
		lengthDraft = { lane, patternId: lanePatternId(lane), value };
	}

	$effect(() => {
		const len = lanePatternLength(orderSongIndex);
		if (len !== null && getRow(orderSongIndex) >= len) {
			setRow(orderSongIndex, Math.max(0, len - 1));
		}
	});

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
		if (getRow(lane) >= length) {
			setRow(lane, Math.max(0, length - 1));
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
							{#each orderLanes as lane (`${lane}-${orderLanes.length}`)}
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
											laneCount={orderLanes.length}
											isActive={orderSongIndex === lane}
											onActivate={projectStore.independentOrders
												? () => activateEditor(lane)
												: undefined}
											bind:currentPatternOrderIndex={
												() => getOrderIndex(lane),
												(position) => setOrderIndex(lane, position)
											}
											bind:selectedRow={
												() => getRow(lane), (row) => setRow(lane, row)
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
												patternEditors[lane]?.markPatternChangeFromUser?.(
													index,
													immediate
												);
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
									() => getOrderIndex(orderSongIndex),
									(position) => setOrderIndex(orderSongIndex, position)
								}
								bind:selectedRow={
									() => getRow(orderSongIndex),
									(row) => setRow(orderSongIndex, row)
								}
								onchannelchange={(songIndex, channelIndex, fieldKey) => {
									activateEditor(songIndex);
									selectedChannelIndex = channelIndex;
									selectedFieldKey = fieldKey;
								}}
								ontoggleplayback={togglePlaybackFromPiano}
								onseekplayback={(orderIndex, row) => {
									if (projectStore.independentOrders) {
										patternEditors[activeEditorIndex]?.playFromPosition(
											orderIndex,
											row
										);
										return;
									}
									const target = masterTransportTarget();
									if (target) transportPlayFromPosition(target, orderIndex, row);
								}} />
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
										title="No songs yet"
										message="Add a song to start tracking."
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
														value={patternLengthText(orderLaneOf(i))}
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
																	orderLaneOf(i),
																	(e.target as HTMLInputElement)
																		.value
																);
															}
														}}
														onblur={() => {
															if (!playbackStore.isPlaying) {
																commitPatternLength(orderLaneOf(i));
															}
														}}
														onkeydown={(e: KeyboardEvent) => {
															if (playbackStore.isPlaying) {
																e.preventDefault();
																return;
															}
															if (e.key === 'Enter') {
																e.preventDefault();
																commitPatternLength(orderLaneOf(i));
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
																		orderLaneOf(i),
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
																		orderLaneOf(i),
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
													title={projectStore.hasSongBanks
														? `Remove AY ${i + 1}`
														: 'Remove song'}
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
											{#key `${i}-${chipProcessor.chip.type}-${patternChip.schema.globalTemplate}`}
												<PatternEditor
													bind:this={patternEditors[i]}
													songIndex={i}
													bind:currentPatternOrderIndex={
														() => getOrderIndex(i),
														(position) => setOrderIndex(i, position)
													}
													bind:selectedRow={
														() => getRow(i), (row) => setRow(i, row)
													}
													{getLaneStart}
													onLanesStart={followLanesFrom}
													isActive={activeEditorIndex === i}
													isPlaybackMaster={i === 0 ||
														projectStore.independentOrders}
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
													initAllChips={initAllChipsForPlayback}
													{initAllChipsForPlayPattern}
													{getSpeedForChip}
													{getSpeedForPlayPattern}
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
								syncChipType={activeChipProcessor?.chip.type} />
						{:else if tabId === 'details'}
							<DetailsView
								{chipProcessors}
								onChipSettingsApplied={() => {
									tuningTableVersion++;
								}} />
						{/if}
					{/snippet}
				</TabView>
			</div>
			{#if projectStore.songs.length > 0 && activeEditorIndex < projectStore.songs.length}
				<div class="flex shrink-0 flex-col border-t border-[var(--color-app-border)]/50">
					{#if settingsStore.showInstrumentPreview && previewRowRequest}
						{#key previewRowRequest.type}
							{#await previewRowRequest.promise then module}
								{@const PreviewRow = module.default}
								<div
									class="flex flex-col gap-2 bg-[var(--color-app-surface)] px-2 py-3">
									<PreviewRow
										chip={previewRowRequest.chip}
										instrumentId={previewInstrumentId}
										tuningTable={previewTuningTable}
										channelIndex={previewChannelIndex}
										channelLabels={previewChannelLabels} />
								</div>
							{/await}
						{/key}
					{/if}
					{#if settingsStore.showOscilloscopes}
						{@const muteTick = channelMuteStore.muteState}
						<div class="border-t border-[var(--color-app-border)]/50">
							<ChannelOscilloscopes
								groups={projectStore.songs.map((_, songIndex) => {
									muteTick;
									const labels = getHardwareChannelLabels(songIndex);
									const multiple = projectStore.songs.length > 1;
									const ordinal = oscilloscopeChipNumber(songIndex);
									const chipName = chipProcessors[songIndex]?.chip.name ?? '';
									const numberedChipName = ordinal
										? `${ordinal} ${chipName}`
										: chipName;
									return {
										title: multiple ? numberedChipName : '',
										channels: labels.map((label, hwIndex) => ({
											label: oscilloscopeChannelLabel(label),
											title: ordinal ? `${ordinal} ${label}` : label,
											muted: isHardwareChannelMuted(songIndex, hwIndex)
										}))
									};
								})}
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
			selectedRow={getRow(orderSongIndex)}
			{selectedFieldKey}
			{selectedChannelIndex}
			currentPatternOrderIndex={getOrderIndex(orderSongIndex)}
			chip={patternChips[activeEditorIndex] ?? activeChipProcessor.chip} />
	{/if}
</div>
