<script lang="ts">
	import type { Pattern, Instrument } from '../../models/song';
	import type {
		ChipProcessor,
		TuningTableSupport,
		InstrumentSupport,
		PreviewNoteSupport,
		VirtualChannelSupport
	} from '../../chips/base/processor';
	import type { AudioService } from '../../services/audio/audio-service';
	import type { Chip } from '../../chips/types';
	import { getColors } from '../../utils/colors';
	import { getFonts } from '../../utils/fonts';
	import { setupCanvas as setupCanvasUtil } from '../../utils/canvas-utils';
	import { getContext, untrack } from 'svelte';
	import { normalizeInstrumentId, isValidInstrumentId } from '../../utils/instrument-id';
	import { PATTERN_EDITOR_CONSTANTS } from './types';
	import { playbackStore } from '../../stores/playback.svelte';
	import { getFormatter, getConverter } from '../../chips/registry';
	import { PatternService } from '../../services/pattern/pattern-service';
	import {
		PatternNavigationService,
		type PatternEditorDirection,
		type PatternEditorLanding
	} from '../../services/pattern/pattern-navigation';
	import {
		horizontalEdgeScrollDirection,
		insetHorizontalViewport,
		nextAutoScrollLeft,
		nextHorizontalScrollLeft,
		type AxisSpan
	} from '../../services/pattern/pattern-cursor-scroll';
	import {
		PatternVisibleRowsService,
		type VisibleRow,
		type VisibleRowsCache
	} from '../../services/pattern/pattern-visible-rows';
	import { PatternEditingService } from '../../services/pattern/pattern-editing';
	import {
		fieldEditPreviews,
		previewChannelForFieldEdit,
		PreviewService
	} from '../../services/audio/preview-service';
	import { PlaybackOrderIndexGate } from '../../services/audio/playback-order-index-gate';
	import { PlaybackSeekScheduler } from '../../services/audio/playback-seek-scheduler';
	import {
		CHANNEL_LEVEL_STRIP_HEIGHT,
		PatternEditorRenderer
	} from '../../ui-rendering/pattern-editor-renderer';
	import { PatternEditorTextParser } from '../../ui-rendering/pattern-editor-text-parser';
	import {
		applyInstrumentColorsToSegments,
		createInstrumentCarryLookup,
		instrumentColorsById
	} from '../../ui-rendering/instrument-pattern-colors';
	import { columnHoverFieldAtX, getColumnAtX } from '../../ui-rendering/pattern-editor-hit-test';
	import { Cache } from '../../utils/memoize';
	import { channelMuteStore } from '../../stores/channel-mute.svelte';
	import {
		channelCountForMute,
		clearedChannelMutes,
		soloChannelMutes
	} from '../../services/audio/channel-mute-plan';
	import { waveformStore } from '../../stores/waveform.svelte';
	import { PatternFieldDetection } from '../../services/pattern/editing/pattern-field-detection';
	import {
		PatternValueUpdates,
		type GenericFieldUpdate
	} from '../../services/pattern/editing/pattern-value-updates';

	import { EffectField } from '../../services/pattern/editing/effect-field';
	import { undoRedoStore } from '../../stores/undo-redo.svelte';
	import { editorStateStore } from '../../stores/editor-state.svelte';
	import type { CursorPosition } from '../../models/actions';
	import {
		ClipboardService,
		type ClipboardContext
	} from '../../services/pattern/clipboard-service';
	import {
		ChannelSwapService,
		type ChannelSwapContext
	} from '../../services/pattern/channel-swap-service';
	import {
		PatternKeyboardShortcutsService,
		type PatternKeyboardShortcutsContext
	} from '../../services/pattern/pattern-keyboard-shortcuts';
	import { patternEditorScrollDelta } from '../../services/pattern/pattern-editor-steps';
	import { autoEnvStore } from '../../stores/auto-env.svelte';
	import { AutoEnvService } from '../../services/pattern/auto-env-service';
	import { EnvelopeModeService } from '../../services/pattern/envelope-mode-service';
	import { PatternRowDataService } from '../../services/pattern/pattern-row-data-service';
	import {
		MAX_CHANNEL_EFFECT_COLUMNS,
		MIN_CHANNEL_EFFECT_COLUMNS,
		getPatternEffectColumnCounts,
		resolveChannelEffectColumnCount,
		schemaHasChannelEffects
	} from '../../chips/base/channel-effect-columns';
	import {
		SelectionBoundsService,
		type SelectionBounds
	} from '../../services/pattern/selection-bounds-service';
	import {
		envelopePeriodToNote,
		noteToEnvelopePeriod
	} from '../../utils/envelope-note-conversion';
	import { themeService } from '../../services/theme/theme-service';
	import { settingsStore } from '../../stores/settings.svelte';
	import { UserScriptsService } from '../../services/user-scripts/user-scripts-service';
	import type { UserScript } from '../../services/user-scripts/types';
	import { PatternTemplateParser } from '../../services/pattern/editing/pattern-template-parsing';
	import { ContextMenu } from '../Menu';
	import InstrumentMacroHoverTooltip from '../Instruments/InstrumentMacroHoverTooltip.svelte';
	import { saaHeaderRoutes } from '../../chips/saa/header-routes';
	import type { PatternColumnTooltip } from '../../chips/base/column-tooltip';
	import type { MenuItem } from '../Menu/types';
	import {
		ACTION_PLAY_FROM_ROW,
		ACTION_SELECT_INSTRUMENT_OR_TABLE_IN_EDITOR,
		buildEditMenuItems
	} from '../../config/keybindings';
	import { tableDisplayCharToId } from '../../utils/table-id';
	import { keybindingsStore } from '../../stores/keybindings.svelte';
	import { ShortcutString } from '../../utils/shortcut-string';
	import { projectStore } from '../../stores/project.svelte';
	import { filterInstrumentsForChip } from '../../services/instrument/instrument-filter';
	import {
		collectPlaybackCarry,
		type PlaybackCarryState
	} from '../../services/audio/play-from-position';
	import { findLastSpeedCommand } from '../../services/audio/playback-speed';
	import {
		getVirtualChannelGroups,
		getHardwareChannelIndex,
		computeEffectiveChannelLabels,
		getTotalVirtualChannelCount,
		clampVirtualChannelCount,
		cloneVirtualChannelRoles,
		toggleVirtualChannelRole,
		virtualChannelRoleMarks,
		MAX_VIRTUAL_CHANNELS_PER_HARDWARE_CHANNEL,
		type VirtualChannelRoleMap
	} from '../../models/virtual-channels';
	import { VirtualChannelService } from '../../services/pattern/virtual-channel-service';
	import { midiService } from '../../services/midi/midi-service';
	import type {
		EditingContext,
		FieldInfo,
		PatternEditingResult
	} from '../../services/pattern/editing/editing-context';

	let {
		songIndex,
		currentPatternOrderIndex = $bindable(0),
		selectedRow = $bindable(0),
		isActive = false,
		isPlaybackMaster = false,
		onfocus,
		onLeaveEditor,
		canFocusOnHover = () => false,
		onaction,
		initAllChips,
		initAllChipsForPlayPattern,
		getSpeedForChip,
		getSpeedForPlayPattern,
		chip,
		chipProcessor,
		tuningTableVersion = 0,
		onChannelMutesChanged
	}: {
		songIndex: number;
		currentPatternOrderIndex: number;
		selectedRow: number;
		isActive?: boolean;
		isPlaybackMaster?: boolean;
		onfocus?: () => void;
		onLeaveEditor?: (
			direction: PatternEditorDirection,
			landing: PatternEditorLanding,
			wrap?: boolean
		) => boolean;
		canFocusOnHover?: () => boolean;
		onaction?: (data: { action: string }) => void;
		initAllChips?: () => void;
		initAllChipsForPlayPattern?: () => void;
		getSpeedForChip?: (chipIndex: number) => number | null;
		getSpeedForPlayPattern?: (chipIndex: number) => number | null;
		chip: Chip;
		chipProcessor: ChipProcessor;
		tuningTableVersion?: number;
		onChannelMutesChanged?: () => void;
	} = $props();

	const patterns = $derived(projectStore.patterns[songIndex] ?? []);
	const patternOrder = $derived(projectStore.patternOrder);
	const tuningTable = $derived.by(() => {
		void tuningTableVersion;
		return projectStore.songs[songIndex]?.tuningTable ?? [];
	});
	const speed = $derived(projectStore.getInitialSpeed());
	const instruments = $derived(filterInstrumentsForChip(projectStore.instruments, chip.type));
	const instrumentColorFingerprint = $derived(
		[...instrumentColorsById(instruments)].map(([id, color]) => `${id}:${color}`).join('|')
	);
	const tables = $derived(projectStore.tables);

	function updatePatterns(newPatterns: Pattern[]): void {
		projectStore.updatePatterns(songIndex, newPatterns);
	}

	let contextMenuPosition = $state<{ x: number; y: number } | null>(null);
	let channelContextMenuPosition = $state<{ x: number; y: number } | null>(null);
	let channelContextMenuHwIndex = $state<number>(-1);
	let channelContextMenuVirtualIndex = $state<number>(-1);
	const editContextMenuItems = $derived(buildEditMenuItems());

	const CHANNEL_LEVEL_DECAY = 0.82;
	const CHANNEL_LEVEL_EPSILON = 0.01;

	let channelLevels: number[] = [];
	let levelStripHeader: {
		rowString: string;
		channelLabels: string[];
		channelMuted: boolean[];
		vcGroups: ReturnType<typeof getVirtualChannelGroups> | undefined;
		channelRoleMarks?: (string | null)[];
	} | null = null;

	const services: { audioService: AudioService } = getContext('container');

	const formatter = $derived.by(() => {
		const next = getFormatter(chip);
		next.virtualChannelMap = projectStore.songs[songIndex]?.virtualChannelMap ?? {};
		return next;
	});
	const converter = $derived.by(() => getConverter(chip));
	const schema = $derived(chip.schema);
	const previewService = new PreviewService();
	let pendingPlaybackPosition: {
		row: number;
		orderIndex?: number;
		timestamp: number;
	} | null = null;
	let playbackRafId: number | null = null;
	let playbackStartTime = 0;
	const orderIndexGate = new PlaybackOrderIndexGate();
	const playbackSeekScheduler = new PlaybackSeekScheduler(() => {
		if (!playbackStore.isPlaying) return;
		discardPendingPlaybackPosition(currentPatternOrderIndex);
		if (services.audioService.playing) {
			services.audioService.stop();
		}
		togglePlayback();
	});
	const pressedKeyChannels = new Map<string, number>();
	let previewInitialized = false;

	function createEmptyPatternForSong(
		patternId: number,
		forSongIndex: number = songIndex
	): Pattern {
		const song = projectStore.songs[forSongIndex];
		const songSchema =
			song?.getSchema() ??
			(forSongIndex === songIndex
				? schema
				: services.audioService.chipProcessors[forSongIndex]?.chip?.schema);
		return PatternService.createEmptyPattern(
			patternId,
			songSchema,
			song?.getEffectiveChannelLabels(),
			song?.defaultPatternLength ?? projectStore.getDefaultPatternLength(),
			projectStore.patterns[forSongIndex]
		);
	}

	$effect(() => {
		if (chipProcessor && chipProcessor.isAudioNodeAvailable()) {
			const withTuningTables = chipProcessor as ChipProcessor & Partial<TuningTableSupport>;
			const withInstruments = chipProcessor as ChipProcessor & Partial<InstrumentSupport>;
			if ('sendInitTuningTable' in chipProcessor && withTuningTables.sendInitTuningTable) {
				withTuningTables.sendInitTuningTable(tuningTable);
			}
			if ('sendInitInstruments' in chipProcessor && withInstruments.sendInitInstruments) {
				withInstruments.sendInitInstruments(instruments);
			}
			chipProcessor.sendInitTables(tables);
			previewInitialized = true;
		}
	});

	let previousEnvelopeAsNote: boolean | undefined;
	let previousDecimalRowNumbers: boolean | undefined;
	let previousTuningTable: number[] | undefined;
	let previousTuningTableVersion: number | undefined;

	$effect(() => {
		const formatterWithOpts = formatter as { tuningTable?: number[]; envelopeAsNote?: boolean };
		if ('envelopeAsNote' in formatterWithOpts) {
			formatterWithOpts.tuningTable = tuningTable;
			const versionChanged = tuningTableVersion !== previousTuningTableVersion;
			if (versionChanged) {
				previousTuningTableVersion = tuningTableVersion;
			}
			const newEnvelopeAsNote = editorStateStore.envelopeAsNote;

			const result = EnvelopeModeService.handleModeChange(
				{ patterns },
				previousEnvelopeAsNote ?? newEnvelopeAsNote,
				newEnvelopeAsNote
			);

			formatterWithOpts.envelopeAsNote = newEnvelopeAsNote;
			previousEnvelopeAsNote = newEnvelopeAsNote;

			const tuningTableChanged = tuningTable !== previousTuningTable;
			if (tuningTableChanged) {
				previousTuningTable = tuningTable;
			}

			if (result.shouldRedraw || tuningTableChanged || versionChanged) {
				if (result.shouldRedraw) {
					updatePatterns(result.updatedPatterns);
				}
				clearAllCaches();
				untrack(() => {
					if (ctx && renderer && textParser) {
						draw();
					}
				});
			}
		}
	});

	$effect(() => {
		const baseFormatter = formatter as { decimalRowNumbers?: boolean };
		const newDecimalRowNumbers = settingsStore.decimalRowNumbers;

		if (previousDecimalRowNumbers !== newDecimalRowNumbers) {
			baseFormatter.decimalRowNumbers = newDecimalRowNumbers;
			previousDecimalRowNumbers = newDecimalRowNumbers;
			clearAllCaches();
			untrack(() => {
				if (ctx && renderer && textParser) {
					draw();
				}
			});
		}
	});

	let canvas: HTMLCanvasElement;
	let ctx: CanvasRenderingContext2D;
	let levelStripCanvas: HTMLCanvasElement | undefined;
	let levelStripCtx: CanvasRenderingContext2D | null = null;
	let containerDiv: HTMLDivElement;
	let pendingDrawRaf: number | null = null;

	let COLORS = $state(getColors());
	let FONTS = $derived.by(() => {
		settingsStore.uiFontFamily;
		return getFonts();
	});

	let fontSize = $derived(settingsStore.patternEditorFontSize);
	let fontFamily = $derived(settingsStore.patternEditorFontFamily);
	let patternEditorFontString = $derived.by(() => {
		const effectiveFontFamily = fontFamily === 'monospace' ? 'monospace' : `"${fontFamily}"`;
		const fontFallback = fontFamily === 'monospace' ? 'monospace' : FONTS.mono;
		return `${fontSize}px ${effectiveFontFamily}, ${fontFallback}`;
	});
	let channelSeparatorWidth = $derived(settingsStore.channelSeparatorWidth);
	let selectionStyle = $derived(settingsStore.selectionStyle);
	let emptyNoteAlignment = $derived(settingsStore.emptyNoteAlignment);
	let canvasWidth = $state(PATTERN_EDITOR_CONSTANTS.DEFAULT_CANVAS_WIDTH);
	let canvasHeight = $state(PATTERN_EDITOR_CONSTANTS.DEFAULT_CANVAS_HEIGHT);
	let lineHeight = $derived(fontSize * PATTERN_EDITOR_CONSTANTS.LINE_HEIGHT_MULTIPLIER);

	let selectedColumn = $state(0);

	let selectionStartRow = $state<number | null>(null);
	let selectionStartColumn = $state<number | null>(null);
	let selectionEndRow = $state<number | null>(null);
	let selectionEndColumn = $state<number | null>(null);
	let isSelecting = $state(false);
	let mouseDownCell: { row: number; column: number } | null = null;
	let pressOnInactiveEditor = false;
	let autoScrollInterval: number | null = null;
	let autoScrollDirection: number = 0;
	let autoScrollXInterval: number | null = null;
	let autoScrollXDirection: -1 | 1 = 1;
	let selectionPointerX = 0;
	let selectionPointerY = 0;
	let isEnterKeyHeld = $state(false);

	const rowStringCache = new Cache<string, string>(500);
	const patternGenericCache = new Cache<string, ReturnType<typeof converter.toGeneric>>(100);
	const cellPositionsCache = new Cache<
		string,
		ReturnType<PatternEditorTextParser['getCellPositions']>
	>(500);
	const rowSegmentsCache = new Cache<
		string,
		ReturnType<PatternEditorTextParser['parseRowString']>
	>(500);
	let textParser: PatternEditorTextParser | null = $state(null);
	let renderer: PatternEditorRenderer | null = $state(null);
	let lastVisibleRowsCache: VisibleRowsCache | null = null;
	let fontReady = $state(false);

	let currentPattern = $derived.by((): Pattern | null => {
		const patternId = patternOrder[currentPatternOrderIndex];
		if (patternId === undefined) return null;
		return patterns.find((pattern) => pattern.id === patternId) ?? null;
	});

	function findOrCreatePattern(patternId: number): Pattern {
		const song = projectStore.songs[songIndex];
		if (!song) {
			return PatternService.createEmptyPattern(
				patternId,
				schema,
				undefined,
				projectStore.getDefaultPatternLength()
			);
		}
		const { pattern, newPatterns } = PatternService.findOrCreatePattern(
			patterns,
			patternId,
			song.getSchema() ?? schema,
			song.getEffectiveChannelLabels(),
			song.defaultPatternLength ?? projectStore.getDefaultPatternLength()
		);
		if (newPatterns !== patterns) {
			updatePatterns(newPatterns);
		}
		return pattern;
	}

	$effect(() => {
		if (!projectStore.songs[songIndex]) return;
		const patternId = patternOrder[currentPatternOrderIndex];
		if (patternId === undefined || currentPattern) return;
		findOrCreatePattern(patternId);
	});

	function clearAllCaches(): void {
		PatternRowDataService.clearAllCaches(
			rowStringCache,
			patternGenericCache,
			cellPositionsCache,
			rowSegmentsCache
		);
		lastVisibleRowsCache = null;
	}

	function bindVirtualChannelLayout(): void {
		const map = projectStore.songs[songIndex]?.virtualChannelMap ?? {};
		formatter.virtualChannelMap = map;
		textParser?.setVirtualChannelMap(map);
		renderer?.setVirtualChannelMap(map);
	}

	let appliedVirtualChannelMapKey = '';
	$effect(() => {
		const key = JSON.stringify(projectStore.songs[songIndex]?.virtualChannelMap ?? {});
		bindVirtualChannelLayout();
		if (key === appliedVirtualChannelMapKey) return;
		appliedVirtualChannelMapKey = key;
		clearAllCaches();
		untrack(() => {
			if (!ctx || !renderer || !textParser || !patternEditorIsShown()) return;
			draw();
		});
	});

	$effect(() => {
		patterns;
		patternOrder;
		clearAllCaches();
		lastVisibleRowsCache = null;
		untrack(() => {
			if (!ctx || !renderer || !textParser || !patternEditorIsShown()) return;
			const previousWidth = canvasWidth;
			updateSize();
			if (canvasWidth !== previousWidth) {
				setupCanvas();
			}
			draw();
		});
	});

	$effect(() => {
		instrumentColorFingerprint;
		untrack(() => scheduleDraw());
	});

	$effect(() => {
		if (schema.chipType !== 'saa') return;
		instruments
			.map((instrument) => (instrument.macros?.noise?.values ?? []).map(String).join(','))
			.join('|');
		untrack(() => scheduleDraw());
	});

	let lastActiveState = false;
	$effect(() => {
		const active = isActive;
		const activityChanged = active !== lastActiveState;
		const becameActive = active && !lastActiveState;
		lastActiveState = active;

		if (!activityChanged) return;

		if (becameActive) {
			clearAllCaches();
			lastVisibleRowsCache = null;
		}
		if (ctx && renderer && textParser) {
			draw();
		}
	});

	function ensurePatternExists(): Pattern | null {
		const patternId = patternOrder[currentPatternOrderIndex];
		if (patternId === undefined) return null;
		return findOrCreatePattern(patternId);
	}

	function getSelectionBounds() {
		return SelectionBoundsService.getSelectionBounds({
			selectionStartRow,
			selectionStartColumn,
			selectionEndRow,
			selectionEndColumn
		});
	}

	function updatePatternInArray(updatedPattern: Pattern): void {
		updatePatterns(PatternService.updatePatternInArray(patterns, updatedPattern));
		const patternCachePrefix = `${updatedPattern.id}:`;
		patternGenericCache.invalidate((key) => key.startsWith(patternCachePrefix));
		rowStringCache.invalidate((key) => key.startsWith(patternCachePrefix));
		lastVisibleRowsCache = null;
	}

	function getCursorPosition(): CursorPosition {
		return {
			row: selectedRow,
			column: selectedColumn,
			patternOrderIndex: currentPatternOrderIndex
		};
	}

	function getPatternHistoryPath(pattern: Pattern): (string | number)[] {
		const patternIndex = patterns.findIndex((p) => p.id === pattern.id);
		return patternIndex >= 0 ? ['patterns', songIndex, patternIndex] : ['patterns', songIndex];
	}

	function changeChannelEffectColumnCount(channelIndex: number, delta: number): void {
		if (playbackStore.isPlaying) return;
		if (!schemaHasChannelEffects(schema)) return;
		const pattern = currentPattern ?? ensurePatternExists();
		if (!pattern) return;
		const channel = pattern.channels[channelIndex];
		if (!channel) return;
		const currentCount = resolveChannelEffectColumnCount(channel);
		const nextCount = currentCount + delta;
		if (
			nextCount < MIN_CHANNEL_EFFECT_COLUMNS ||
			nextCount > MAX_CHANNEL_EFFECT_COLUMNS ||
			nextCount === currentCount
		) {
			return;
		}
		const oldPatterns = patterns;
		const newPatterns = PatternService.setChannelEffectColumnCount(
			patterns,
			channelIndex,
			nextCount
		);
		projectStore.recordHistory(
			{
				type: 'pattern.edit',
				label: delta > 0 ? 'Add effect column' : 'Remove effect column',
				affectedDomains: ['patterns']
			},
			[projectStore.createSetDiff(['patterns', songIndex], oldPatterns, newPatterns)]
		);
		updatePatterns(newPatterns);
		const updatedCurrent = newPatterns.find((item) => item.id === pattern.id) ?? newPatterns[0];
		if (updatedCurrent && chipProcessor && chipProcessor.isAudioNodeAvailable()) {
			chipProcessor.sendInitPattern(updatedCurrent, currentPatternOrderIndex);
		}
		clearAllCaches();
		updateSize();
		setupCanvas();
		draw();
	}

	function recordPatternEdit(oldPattern: Pattern, newPattern: Pattern, bulk = false): void {
		projectStore.recordHistory(
			{
				type: bulk ? 'pattern.bulkEdit' : 'pattern.edit',
				label: bulk
					? `Bulk edit pattern ${oldPattern.id}`
					: `Edit pattern ${oldPattern.id}`,
				affectedDomains: ['patterns'],
				beforeSelection: getCursorPosition(),
				afterSelection: getCursorPosition()
			},
			[projectStore.createSetDiff(getPatternHistoryPath(oldPattern), oldPattern, newPattern)]
		);
	}

	function refreshAfterVirtualChannelChange(): void {
		sendVirtualChannelConfigToProcessor();
		const pattern = currentPattern ?? ensurePatternExists();
		if (pattern) {
			chipProcessor.sendInitPattern(pattern, currentPatternOrderIndex);
		}
		clearAllCaches();
		updateSize();
		setupCanvas();
		draw();
	}

	function recordBulkPatternEdit(oldPattern: Pattern, newPattern: Pattern): void {
		recordPatternEdit(oldPattern, newPattern, true);
	}

	export function resetToBeginning() {
		selectedRow = 0;
		currentPatternOrderIndex = 0;
	}

	function discardPendingPlaybackPosition(pinnedOrderIndex?: number): void {
		pendingPlaybackPosition = null;
		playbackStartTime = performance.now();
		if (playbackRafId !== null) {
			cancelAnimationFrame(playbackRafId);
			playbackRafId = null;
		}
		if (pinnedOrderIndex !== undefined) {
			orderIndexGate.pin(pinnedOrderIndex);
		}
	}

	export function setPatternOrderIndex(index: number) {
		if (index >= 0 && index < patternOrder.length) {
			currentPatternOrderIndex = index;
			discardPendingPlaybackPosition(index);
		}
	}

	export function getSelectedColumn(): number {
		return selectedColumn;
	}

	export function requestRedraw(): void {
		clearAllCaches();
		lastVisibleRowsCache = null;
		if (ctx && renderer && textParser) {
			draw();
		}
	}

	export function focusCanvas(): void {
		canvas?.focus();
	}

	export function placeCursor(landing: PatternEditorLanding): void {
		selectionStartRow = null;
		selectionStartColumn = null;
		selectionEndRow = null;
		selectionEndColumn = null;
		mouseDownCell = null;
		pressOnInactiveEditor = false;
		const pattern = currentPattern || ensurePatternExists();
		if (!pattern) return;
		const state = {
			selectedRow,
			currentPatternOrderIndex,
			selectedColumn
		};
		const context = buildNavigationContext(pattern);
		if (landing === 'first-column') {
			selectedColumn = 0;
			return;
		}
		if (landing === 'last-column') {
			selectedColumn = PatternNavigationService.moveToRowEnd(state, context).selectedColumn;
			return;
		}
		selectedColumn = PatternNavigationService.moveToPreviousChannel(
			{ ...state, selectedColumn: 0 },
			context
		).selectedColumn;
	}

	function patternScrollViewport(scroller: HTMLElement): AxisSpan {
		const rect = scroller.getBoundingClientRect();
		const left = rect.left + scroller.clientLeft;
		const right = left + scroller.clientWidth;
		const obstacles: AxisSpan[] = [];
		for (const child of scroller.children) {
			if (!(child instanceof HTMLElement)) continue;
			const position = getComputedStyle(child).position;
			if (position !== 'sticky' && position !== 'fixed') continue;
			const childRect = child.getBoundingClientRect();
			if (childRect.width <= 0 || childRect.height <= 0) continue;
			if (childRect.bottom <= rect.top || childRect.top >= rect.bottom) continue;
			obstacles.push({ left: childRect.left, right: childRect.right });
		}
		return insetHorizontalViewport({ left, right }, obstacles);
	}

	export function scrollCursorIntoView(): void {
		if (!canvas) return;
		const scroller = canvas.closest('[data-song-pattern-scroll]');
		const pattern = currentPattern;
		if (!(scroller instanceof HTMLElement) || !pattern) {
			canvas.scrollIntoView({ block: 'nearest', inline: 'nearest' });
			return;
		}
		const rowString = getPatternRowData(pattern, selectedRow);
		const cells = getCellPositions(rowString, selectedRow);
		const cell = cells[selectedColumn];
		if (!cell) {
			canvas.scrollIntoView({ block: 'nearest', inline: 'nearest' });
			return;
		}
		const canvasRect = canvas.getBoundingClientRect();
		const cellLeft = canvasRect.left + canvas.clientLeft + cell.x;
		const next = nextHorizontalScrollLeft(
			scroller.scrollLeft,
			patternScrollViewport(scroller),
			{ left: cellLeft, right: cellLeft + cell.width }
		);
		if (Math.abs(next - scroller.scrollLeft) > 0.5) {
			scroller.scrollLeft = next;
		}
	}

	$effect(() => {
		if (!isActive) return;
		void selectedColumn;
		void canvasWidth;
		const frame = requestAnimationFrame(() => {
			untrack(() => scrollCursorIntoView());
		});
		return () => cancelAnimationFrame(frame);
	});

	export function getCanvas(): HTMLCanvasElement | undefined {
		return canvas;
	}

	export function getSelectedFieldKey(): string | null {
		if (patternOrder.length === 0) return null;
		const pattern = currentPattern;
		if (!pattern || selectedRow < 0 || selectedRow >= pattern.length) return null;

		const rowString = getPatternRowData(pattern, selectedRow);
		const cellPositions = getCellPositions(rowString, selectedRow);

		if (selectedColumn < 0 || selectedColumn >= cellPositions.length) return null;
		const cell = cellPositions[selectedColumn];
		return cell?.fieldKey || null;
	}

	export function getSelectedChannelIndex(): number {
		return getChannelIndexAtCursor();
	}

	export function getCurrentPatternLength(): number | null {
		if (patternOrder.length === 0) return null;
		const pattern = currentPattern;
		return pattern?.length ?? null;
	}

	export function getCurrentPatternOrderIndex(): number {
		return currentPatternOrderIndex;
	}

	export function setSelectedRow(row: number) {
		const pattern = currentPattern || ensurePatternExists();
		if (pattern && row >= 0 && row < pattern.length) {
			selectedRow = row;
		}
	}

	export function resizePatternTo(newLength: number): void {
		const pattern = currentPattern || ensurePatternExists();
		if (!pattern) return;

		if (newLength < 1 || newLength > 256) {
			return;
		}

		if (newLength === pattern.length) {
			return;
		}

		const resizedPattern = PatternService.resizePattern(pattern, newLength, schema);
		projectStore.recordHistory(
			{
				type: 'pattern.resize',
				label: `Resize pattern ${pattern.id}`,
				affectedDomains: ['patterns'],
				beforeSelection: getCursorPosition(),
				afterSelection: {
					...getCursorPosition(),
					row: Math.min(selectedRow, resizedPattern.length - 1)
				}
			},
			[projectStore.createSetDiff(getPatternHistoryPath(pattern), pattern, resizedPattern)]
		);
		const newPatterns = PatternService.updatePatternInArray(patterns, resizedPattern);
		updatePatterns(newPatterns);

		if (selectedRow >= resizedPattern.length) {
			selectedRow = resizedPattern.length - 1;
		}

		lastDrawnPatternLength = -1;
		lastVisibleRowsCache = null;
		clearAllCaches();
		draw();
	}

	function resolveSchemaForSong(forSongIndex: number) {
		const song = projectStore.songs[forSongIndex];
		return (
			song?.getSchema() ??
			(forSongIndex === songIndex
				? schema
				: services.audioService.chipProcessors[forSongIndex]?.chip?.schema)
		);
	}

	function insertPatternRow(): void {
		if (playbackStore.isPlaying) return;

		const patternId = patternOrder[currentPatternOrderIndex];
		const rowIndex = selectedRow;
		const beforePatterns = projectStore.patterns.map((songPatterns) => [...songPatterns]);
		let changed = false;

		for (let j = 0; j < projectStore.patterns.length; j++) {
			const songPatterns = projectStore.patterns[j];
			const pattern = songPatterns.find((p) => p.id === patternId);
			if (!pattern) continue;
			const next = PatternService.insertRowAt(pattern, rowIndex, resolveSchemaForSong(j));
			if (!next) continue;
			changed = true;
			projectStore.updatePatterns(j, PatternService.updatePatternInArray(songPatterns, next));
		}

		if (!changed) return;

		projectStore.recordHistory(
			{
				type: 'pattern.insertRow',
				label: `Insert row in pattern ${patternId}`,
				affectedDomains: ['patterns'],
				beforeSelection: getCursorPosition(),
				afterSelection: getCursorPosition()
			},
			[projectStore.createSetDiff(['patterns'], beforePatterns, projectStore.patterns)]
		);

		selectionStartRow = null;
		selectionStartColumn = null;
		selectionEndRow = null;
		selectionEndColumn = null;
		clearAllCaches();
		draw();
	}

	function removePatternRow(): void {
		if (playbackStore.isPlaying) return;

		const patternId = patternOrder[currentPatternOrderIndex];
		const rowIndex = selectedRow;
		const beforePatterns = projectStore.patterns.map((songPatterns) => [...songPatterns]);
		let changed = false;

		for (let j = 0; j < projectStore.patterns.length; j++) {
			const songPatterns = projectStore.patterns[j];
			const pattern = songPatterns.find((p) => p.id === patternId);
			if (!pattern) continue;
			const next = PatternService.removeRowAt(pattern, rowIndex, resolveSchemaForSong(j));
			if (!next) continue;
			changed = true;
			projectStore.updatePatterns(j, PatternService.updatePatternInArray(songPatterns, next));
		}

		if (!changed) return;

		projectStore.recordHistory(
			{
				type: 'pattern.removeRow',
				label: `Remove row in pattern ${patternId}`,
				affectedDomains: ['patterns'],
				beforeSelection: getCursorPosition(),
				afterSelection: getCursorPosition()
			},
			[projectStore.createSetDiff(['patterns'], beforePatterns, projectStore.patterns)]
		);

		selectionStartRow = null;
		selectionStartColumn = null;
		selectionEndRow = null;
		selectionEndColumn = null;
		clearAllCaches();
		draw();
	}

	export function hasSelection(): boolean {
		return (
			selectionStartRow !== null &&
			selectionStartColumn !== null &&
			selectionEndRow !== null &&
			selectionEndColumn !== null &&
			(selectionStartRow !== selectionEndRow || selectionStartColumn !== selectionEndColumn)
		);
	}

	export function clearSelection(): void {
		if (
			selectionStartRow === null &&
			selectionStartColumn === null &&
			selectionEndRow === null &&
			selectionEndColumn === null &&
			!isSelecting
		) {
			return;
		}
		selectionStartRow = null;
		selectionStartColumn = null;
		selectionEndRow = null;
		selectionEndColumn = null;
		isSelecting = false;
		mouseDownCell = null;
		pressOnInactiveEditor = false;
		stopSelectionAutoScroll();
		window.removeEventListener('mousemove', handleGlobalMouseMove);
		window.removeEventListener('mouseup', handleCanvasMouseUp);
		scheduleDraw();
	}

	export async function applyScript(script: UserScript): Promise<void> {
		const bounds = getSelectionBounds();
		if (!bounds) return;

		const patternId = patternOrder[currentPatternOrderIndex];
		const originalPattern = findOrCreatePattern(patternId);

		const selectedChannels = getSelectedChannels(originalPattern, bounds);

		try {
			const updatedPattern = await UserScriptsService.runScript(script, {
				pattern: originalPattern,
				bounds,
				converter,
				selectedChannels,
				schema
			});

			recordBulkPatternEdit(originalPattern, updatedPattern);
			updatePatternInArray(updatedPattern);
			clearAllCaches();
			draw();
		} catch (error) {
			console.error('Error executing user script:', error);
		}
	}

	function getSelectedChannels(pattern: Pattern, bounds: SelectionBounds): Set<number> {
		const channels = new Set<number>();
		const rowString = getPatternRowData(pattern, bounds.minRow);
		const cellPositions = getCellPositions(rowString, bounds.minRow);

		for (let col = bounds.minCol; col <= bounds.maxCol && col < cellPositions.length; col++) {
			const cell = cellPositions[col];
			if (!cell.fieldKey) continue;

			const isGlobal = !!schema.globalFields?.[cell.fieldKey];
			if (isGlobal) continue;

			const channelIndex = PatternTemplateParser.calculateChannelIndexForField(
				cell.fieldKey,
				cell.charIndex,
				rowString,
				schema,
				getPatternEffectColumnCounts(pattern)
			);
			channels.add(channelIndex);
		}

		return channels;
	}

	export function isEnterPlayFromRowActive(): boolean {
		return isEnterKeyHeld;
	}

	export function clearEnterPlayFromRowState(): void {
		isEnterKeyHeld = false;
	}

	function mergeSpeedCarry(
		carry: PlaybackCarryState | null,
		orderIndex: number,
		startRow: number,
		chipIndex: number
	): PlaybackCarryState | null {
		const speedState = findLastSpeedCommand(
			projectStore.patterns,
			patternOrder,
			orderIndex,
			startRow - 1,
			projectStore.tables
		);
		if (!speedState) return carry;
		const next: PlaybackCarryState = carry ? { ...carry } : {};
		if (speedState.speed !== undefined) next.speed = speedState.speed;
		if (chipIndex === speedState.ownerChipIndex) {
			next.speedTable = speedState.speedTable;
			next.speedTablePosition = speedState.speedTablePosition;
		} else {
			delete next.speedTable;
			delete next.speedTablePosition;
		}
		return next;
	}

	function buildCarryPlayOptions(orderIndex: number, startRow: number) {
		const tables = projectStore.tables;
		const chipProcessors = services.audioService.chipProcessors;
		if (chipProcessors.length > 1) {
			return {
				getCarryForChip: (chipIndex: number) => {
					const songPatterns = projectStore.patterns[chipIndex] ?? [];
					const schema = chipProcessors[chipIndex]?.chip?.schema;
					if (!schema) return mergeSpeedCarry(null, orderIndex, startRow, chipIndex);
					return mergeSpeedCarry(
						collectPlaybackCarry(
							patternOrder,
							(id) => songPatterns.find((p) => p.id === id),
							orderIndex,
							startRow,
							schema,
							tables,
							(logicalIndex) =>
								getHardwareChannelIndex(
									logicalIndex,
									schema.channelLabels ?? [],
									projectStore.songs[chipIndex]?.virtualChannelMap ?? {}
								)
						),
						orderIndex,
						startRow,
						chipIndex
					);
				}
			};
		}
		return {
			carry: chip.schema
				? mergeSpeedCarry(
						collectPlaybackCarry(
							patternOrder,
							findOrCreatePattern,
							orderIndex,
							startRow,
							chip.schema,
							tables,
							(logicalIndex) =>
								getHardwareChannelIndex(
									logicalIndex,
									chip.schema.channelLabels ?? [],
									projectStore.songs[songIndex]?.virtualChannelMap ?? {}
								)
						),
						orderIndex,
						startRow,
						songIndex
					)
				: mergeSpeedCarry(null, orderIndex, startRow, songIndex)
		};
	}

	export function playFromPosition(orderIndex: number, row: number): void {
		lastPatternOrderIndexFromPlayback = orderIndex;
		discardPendingPlaybackPosition(orderIndex);
		playbackSeekScheduler.cancel();
		if (currentPatternOrderIndex !== orderIndex) currentPatternOrderIndex = orderIndex;
		selectedRow = Math.max(0, row);
		if (services.audioService.playing) services.audioService.stop();
		playbackStore.isPlaying = true;
		playFromCursor();
	}

	export function playFromCursor() {
		if (!chipProcessor || !chipProcessor.isAudioNodeAvailable()) {
			console.warn('Audio processor not available or not initialized');
			return;
		}

		try {
			if (!currentPattern) {
				console.warn('No pattern selected');
				return;
			}

			initAllChips?.();
			discardPendingPlaybackPosition();

			services.audioService.playFromRow(
				selectedRow,
				currentPatternOrderIndex,
				getSpeedForChip,
				buildCarryPlayOptions(currentPatternOrderIndex, selectedRow)
			);
		} catch (error) {
			console.error('Error during playback from cursor:', error);
			services.audioService.stop();
		}
	}

	export function playPattern() {
		if (!chipProcessor || !chipProcessor.isAudioNodeAvailable()) {
			console.warn('Audio processor not available or not initialized');
			return;
		}

		try {
			if (!currentPattern) {
				console.warn('No pattern selected');
				return;
			}

			initAllChipsForPlayPattern?.();
			discardPendingPlaybackPosition();
			orderIndexGate.clear();

			const orderIndexForBacktrack =
				services.audioService.getPlayPatternId() !== null
					? Math.max(0, patternOrder.indexOf(currentPattern.id))
					: 0;

			services.audioService.playFromRow(0, 0, getSpeedForPlayPattern ?? getSpeedForChip, {
				...buildCarryPlayOptions(orderIndexForBacktrack, 0)
			});
		} catch (error) {
			console.error('Error during play pattern:', error);
			services.audioService.stop();
		}
	}

	export function togglePlayback() {
		if (!chipProcessor || !chipProcessor.isAudioNodeAvailable()) {
			console.warn('Audio processor not available or not initialized');
			return;
		}

		try {
			if (!services.audioService.playing) {
				if (!currentPattern) {
					console.warn('No pattern selected');
					return;
				}

				initAllChips?.();
				discardPendingPlaybackPosition();

				const defaultGetSpeed = () => projectStore.getInitialSpeed();

				services.audioService.playFromRow(
					0,
					currentPatternOrderIndex,
					getSpeedForChip ?? defaultGetSpeed,
					buildCarryPlayOptions(currentPatternOrderIndex, 0)
				);
			}
		} catch (error) {
			console.error('Error during playback toggle:', error);
			services.audioService.stop();
		}
	}

	function initPlayback() {
		const pattern = currentPattern ?? ensurePatternExists();
		if (!pattern) return;
		sendVirtualChannelConfigToProcessor();
		chipProcessor.sendInitPattern(pattern, currentPatternOrderIndex);
		chipProcessor.sendInitSpeed(speed);

		const withTuningTables = chipProcessor as ChipProcessor & Partial<TuningTableSupport>;
		const withInstruments = chipProcessor as ChipProcessor & Partial<InstrumentSupport>;
		if ('sendInitTuningTable' in chipProcessor && withTuningTables.sendInitTuningTable) {
			withTuningTables.sendInitTuningTable(tuningTable);
		}
		if ('sendInitInstruments' in chipProcessor && withInstruments.sendInitInstruments) {
			withInstruments.sendInitInstruments(instruments);
		}
	}

	function pausePlayback() {
		playbackSeekScheduler.cancel();
		services.audioService.stop();
		orderIndexGate.clear();
	}

	function getCellPositions(
		rowString: string,
		rowIndex: number
	): ReturnType<PatternEditorTextParser['getCellPositions']> {
		if (!textParser) return [];
		return textParser.getCellPositions(rowString, rowIndex);
	}

	function getTotalCellCount(rowString: string): number {
		return rowString.replace(/\s/g, '').length;
	}

	function getVisibleRows(pattern: Pattern): VisibleRow[] {
		const { rows, cache } = PatternVisibleRowsService.getVisibleRows(
			pattern,
			{
				patterns,
				patternOrder,
				currentPatternOrderIndex,
				selectedRow,
				canvasHeight,
				lineHeight,
				createPatternIfMissing: (patternId: number) => {
					const newPattern = createEmptyPatternForSong(patternId);
					if (projectStore.songs[songIndex]) {
						updatePatterns([...patterns, newPattern]);
					}
					return newPattern;
				}
			},
			lastVisibleRowsCache
		);
		lastVisibleRowsCache = cache;
		return rows;
	}

	function setupCanvas(): boolean {
		if (!canvas) return false;

		ctx = canvas.getContext('2d')!;
		setupLevelStripCanvas();

		try {
			const fontString = patternEditorFontString;

			canvas.style.fontFeatureSettings = "'liga' 0, 'calt' 0";
			canvas.style.fontVariantLigatures = 'none';

			ctx.font = fontString;
			updateSize();

			setupCanvasUtil({
				canvas,
				ctx,
				width: canvasWidth,
				height: canvasHeight,
				fontSize: fontSize,
				fonts: { ...FONTS, mono: fontString },
				textBaseline: 'middle'
			});

			ctx.font = fontString;

			textParser = new PatternEditorTextParser(
				schema,
				formatter,
				COLORS,
				ctx,
				rowSegmentsCache,
				cellPositionsCache
			);

			renderer = new PatternEditorRenderer({
				ctx,
				colors: COLORS,
				canvasWidth,
				lineHeight,
				schema,
				channelSeparatorWidth,
				selectionStyle,
				emptyNoteAlignment
			});
			bindVirtualChannelLayout();

			if (fontFamily && fontFamily !== 'monospace') {
				const fontSpec = `${fontSize}px "${fontFamily}"`;
				const isFontLoaded = document.fonts.check(fontSpec);

				if (!isFontLoaded) {
					fontReady = false;
					document.fonts
						.load(fontSpec)
						.then(() => {
							if (ctx && canvas) {
								ctx.font = fontString;
								if (levelStripCtx) {
									levelStripCtx.font = fontString;
								}
								clearAllCaches();
								updateSize();
								draw();
								fontReady = true;
							}
						})
						.catch((e) => {
							console.warn(`Failed to load font: ${fontFamily}`, e);
							if (ctx && canvas) draw();
							fontReady = true;
						});
					return false;
				}
			}

			fontReady = true;
			return true;
		} catch (error) {
			console.error('Error during canvas setup:', error);
			fontReady = true;
			return true;
		}
	}

	$effect(() => {
		const unsubscribe = themeService.onColorChange(() => {
			requestAnimationFrame(() => {
				COLORS = getColors();
				clearAllCaches();
				if (document.hidden) return;
				if (ctx && canvas && renderer && textParser) {
					textParser = new PatternEditorTextParser(
						schema,
						formatter,
						COLORS,
						ctx,
						rowSegmentsCache,
						cellPositionsCache
					);
					renderer = new PatternEditorRenderer({
						ctx,
						colors: COLORS,
						canvasWidth,
						lineHeight,
						schema,
						channelSeparatorWidth,
						selectionStyle,
						emptyNoteAlignment
					});
					bindVirtualChannelLayout();
					draw();
				}
			});
		});
		return unsubscribe;
	});

	function getChipIndex(): number {
		const found = services.audioService.chipProcessors.findIndex((p) => p === chipProcessor);
		if (found >= 0) return found;
		const count = Math.max(
			services.audioService.chipProcessors.length,
			projectStore.songs.length
		);
		if (songIndex >= 0 && songIndex < count) return songIndex;
		return -1;
	}

	function getChannelMutedState(pattern: Pattern): boolean[] {
		const chipIndex = getChipIndex();
		return pattern.channels.map(
			(_, index) => chipIndex >= 0 && channelMuteStore.isChannelMuted(chipIndex, index)
		);
	}

	function computeDisplayChannelLevels(): { levels: number[]; active: boolean } {
		const chipIndex = getChipIndex();
		const logicalLevels = chipIndex >= 0 ? waveformStore.getChannelLevels(chipIndex) : [];
		const hwLabels = schema.channelLabels ?? ['A', 'B', 'C'];
		const vcMap = projectStore.songs[songIndex]?.virtualChannelMap ?? {};
		const virtualCount = getTotalVirtualChannelCount(hwLabels.length, vcMap);
		const prev = channelLevels;
		const levels = new Array<number>(virtualCount);
		let anyLevel = false;

		for (let vi = 0; vi < virtualCount; vi++) {
			const muted = chipIndex >= 0 && channelMuteStore.isChannelMuted(chipIndex, vi);
			const peak = muted ? 0 : (logicalLevels[vi] ?? 0);
			const previous = prev[vi] ?? 0;
			let value = peak >= previous ? peak : previous * CHANNEL_LEVEL_DECAY;
			if (value < CHANNEL_LEVEL_EPSILON) value = 0;
			levels[vi] = value;
			if (value > 0) anyLevel = true;
		}

		return {
			levels,
			active: anyLevel || playbackStore.isPlaying
		};
	}

	function applyChannelEffectColumnCounts(pattern: Pattern): void {
		const counts = getPatternEffectColumnCounts(pattern);
		textParser?.setChannelEffectColumnCounts(counts);
		renderer?.setChannelEffectColumnCounts(counts);
	}

	function getPatternRowData(
		pattern: Pattern,
		rowIndex: number,
		options?: { debug?: boolean }
	): string {
		bindVirtualChannelLayout();
		applyChannelEffectColumnCounts(pattern);
		return PatternRowDataService.getRowData(
			{
				pattern,
				rowIndex,
				converter,
				formatter,
				schema,
				patternGenericCache,
				rowStringCache
			},
			options
		);
	}

	function getHeaderRowContext(patternToDraw: Pattern): {
		rowString: string;
		channelLabels: string[];
		channelMuted: boolean[];
		vcGroups: ReturnType<typeof getVirtualChannelGroups> | undefined;
		channelRoleMarks?: (string | null)[];
	} | null {
		if (patternToDraw.length <= 0) return null;

		const song = projectStore.songs[songIndex];
		const hwLabels = schema.channelLabels ?? ['A', 'B', 'C'];
		return {
			rowString: getPatternRowData(patternToDraw, 0),
			channelLabels: patternToDraw.channels.map((ch) => ch.label),
			channelMuted: getChannelMutedState(patternToDraw),
			vcGroups: song
				? getVirtualChannelGroups(hwLabels, song.virtualChannelMap ?? {})
				: undefined,
			channelRoleMarks: song
				? virtualChannelRoleMarks(
						patternToDraw.channels.length,
						hwLabels,
						song.virtualChannelMap,
						song.virtualChannelRoles,
						schema.virtualChannelRoles
					)
				: undefined
		};
	}

	function drawPatternGrid(): void {
		if (!ctx || !renderer || !textParser) return;
		if (document.hidden) return;

		renderer.drawBackground(canvasHeight);

		const patternId = patternOrder[currentPatternOrderIndex];
		const patternToDraw = findOrCreatePattern(patternId);
		if (!patternToDraw) return;

		const visibleRows = getVisibleRows(patternToDraw);
		const bounds = getSelectionBounds();
		const channelMutedByPatternId = new Map<number, boolean[]>();
		const instrumentColors = instrumentColorsById(instruments);
		const instrumentCarry =
			instrumentColors.size > 0
				? createInstrumentCarryLookup(patternOrder, (patternId) =>
						patterns.find((pattern) => pattern.id === patternId)
					)
				: null;

		function getCachedChannelMuted(pattern: Pattern): boolean[] {
			let muted = channelMutedByPatternId.get(pattern.id);
			if (muted === undefined) {
				muted = getChannelMutedState(pattern);
				channelMutedByPatternId.set(pattern.id, muted);
			}
			return muted;
		}

		for (const row of visibleRows) {
			const y = row.displayIndex * lineHeight;

			if (row.isEmpty) {
				continue;
			}

			if (row.isGhost) {
				ctx.globalAlpha = 0.3;
			} else {
				ctx.globalAlpha = 1.0;
			}

			const patternToRender = findOrCreatePattern(row.patternIndex);
			applyChannelEffectColumnCounts(patternToRender);
			if (row.rowIndex >= 0 && row.rowIndex < patternToRender.length) {
				const rowString = getPatternRowData(patternToRender, row.rowIndex);

				if (!textParser || !renderer) continue;
				const parsedSegments = textParser.parseRowString(rowString, row.rowIndex);
				const segments = instrumentCarry
					? applyInstrumentColorsToSegments(
							parsedSegments,
							rowString,
							instrumentColors,
							instrumentCarry.idsAt(row.orderIndex, row.rowIndex)
						)
					: parsedSegments;
				const cellPositions = getCellPositions(rowString, row.rowIndex);
				const channelMuted = getCachedChannelMuted(patternToRender);

				const isCurrentPattern = row.patternIndex === patternId;
				const isInSelection =
					isCurrentPattern &&
					bounds &&
					row.rowIndex >= bounds.minRow &&
					row.rowIndex <= bounds.maxRow;

				let selectionStartCol: number | null = null;
				let selectionEndCol: number | null = null;

				if (isInSelection && bounds) {
					selectionStartCol = bounds.minCol;
					selectionEndCol = bounds.maxCol;
				}

				const cursorOverride = pressOnInactiveEditor ? mouseDownCell : null;

				renderer.drawRow({
					rowString,
					y,
					isSelected:
						isActive &&
						isCurrentPattern &&
						(cursorOverride ? row.rowIndex === cursorOverride.row : row.isSelected),
					rowIndex: row.rowIndex,
					selectedColumn: cursorOverride?.column ?? selectedColumn,
					segments,
					cellPositions,
					channelMuted,
					selectionStartCol,
					selectionEndCol
				});
			}
		}

		ctx.globalAlpha = 1.0;

		const header = getHeaderRowContext(patternToDraw);
		if (header) {
			renderer.drawChannelSeparators(header.rowString, canvasHeight, header.vcGroups);
		}
	}

	function drawHeaderOverlay(): void {
		if (!ctx || !renderer || !textParser) return;
		if (document.hidden) return;

		const patternId = patternOrder[currentPatternOrderIndex];
		const patternToDraw = findOrCreatePattern(patternId);
		if (!patternToDraw) return;

		const header = getHeaderRowContext(patternToDraw);
		if (!header) return;
		levelStripHeader = header;

		applyChannelEffectColumnCounts(patternToDraw);
		renderer.drawChannelLabels({
			rowString: header.rowString,
			channelLabels: header.channelLabels,
			channelMuted: header.channelMuted,
			virtualChannelGroups: header.vcGroups,
			channelRoleMarks: header.channelRoleMarks,
			effectColumnControlsEnabled: !playbackStore.isPlaying,
			headerRoutes:
				schema.chipType === 'saa'
					? saaHeaderRoutes({
							patterns,
							patternOrder,
							orderIndex: currentPatternOrderIndex,
							row: selectedRow,
							virtualChannelMap: projectStore.songs[songIndex]?.virtualChannelMap,
							hardwareLabels: schema.channelLabels,
							instruments
						})
					: undefined
		});
		drawChannelLevelStripOverlay();
	}

	function drawChannelLevelStripOverlay(): void {
		if (!levelStripCtx || !renderer) return;
		if (document.hidden) return;
		const header = levelStripHeader;
		if (!header || !settingsStore.showChannelVolumeBars || channelLevels.length === 0) {
			levelStripCtx.clearRect(0, 0, canvasWidth, CHANNEL_LEVEL_STRIP_HEIGHT);
			return;
		}

		renderer.drawChannelLevelStripOnOverlay(levelStripCtx, {
			rowString: header.rowString,
			channelLabels: header.channelLabels,
			channelMuted: header.channelMuted,
			virtualChannelGroups: header.vcGroups,
			channelLevels
		});
	}

	function setupLevelStripCanvas(): void {
		if (!levelStripCanvas) return;
		levelStripCtx = levelStripCanvas.getContext('2d');
		if (!levelStripCtx) return;
		setupCanvasUtil({
			canvas: levelStripCanvas,
			ctx: levelStripCtx,
			width: canvasWidth,
			height: CHANNEL_LEVEL_STRIP_HEIGHT,
			fontSize,
			fonts: { ...FONTS, mono: patternEditorFontString }
		});
		levelStripCtx.font = patternEditorFontString;
	}

	function draw() {
		bindVirtualChannelLayout();
		drawPatternGrid();
		drawHeaderOverlay();
	}

	function patternEditorIsShown(): boolean {
		return !document.hidden && !!containerDiv && containerDiv.getClientRects().length > 0;
	}

	function scheduleDraw(): void {
		if (pendingDrawRaf !== null || !patternEditorIsShown()) return;
		pendingDrawRaf = requestAnimationFrame(() => {
			pendingDrawRaf = null;
			if (patternEditorIsShown()) draw();
		});
	}

	$effect(() => {
		playbackStore.isPlaying;
		untrack(() => {
			if (ctx && renderer && textParser && fontReady && !document.hidden) {
				drawHeaderOverlay();
			}
		});
	});

	$effect(() => {
		songIndex;
		schema;
		const showBars = settingsStore.showChannelVolumeBars;

		let cancelled = false;
		let rafId = 0;

		if (!showBars) {
			if (channelLevels.length > 0) {
				channelLevels = [];
				drawChannelLevelStripOverlay();
			}
			return;
		}

		const tick = () => {
			if (cancelled) return;
			rafId = requestAnimationFrame(tick);

			if (document.hidden) return;

			const { levels, active } = computeDisplayChannelLevels();
			const playing = playbackStore.isPlaying;

			if (!playing && !active) {
				if (channelLevels.length > 0) {
					channelLevels = [];
					drawChannelLevelStripOverlay();
				}
				return;
			}

			let changed = levels.length !== channelLevels.length;
			if (!changed) {
				for (let i = 0; i < levels.length; i++) {
					if (levels[i] !== channelLevels[i]) {
						changed = true;
						break;
					}
				}
			}

			if (changed) {
				channelLevels = levels;
				drawChannelLevelStripOverlay();
			}
		};

		rafId = requestAnimationFrame(tick);

		return () => {
			cancelled = true;
			cancelAnimationFrame(rafId);
		};
	});

	function buildNavigationContext(pattern: Pattern) {
		return {
			patterns,
			patternOrder,
			currentPattern: pattern,
			converter,
			formatter,
			schema,
			getCellPositions
		};
	}

	function tryLeaveEditor(
		direction: PatternEditorDirection,
		landing: PatternEditorLanding,
		wrap = false
	): boolean {
		if (!onLeaveEditor?.(direction, landing, wrap)) return false;
		selectionStartRow = null;
		selectionStartColumn = null;
		selectionEndRow = null;
		selectionEndColumn = null;
		scheduleDraw();
		return true;
	}

	function moveRow(delta: number) {
		if (playbackStore.isPlaying) return;

		const pattern = currentPattern || ensurePatternExists();
		if (!pattern) return;

		const navigationState = PatternNavigationService.moveRow(
			{
				selectedRow,
				currentPatternOrderIndex,
				selectedColumn
			},
			{
				patterns,
				patternOrder,
				currentPattern: pattern,
				converter,
				formatter,
				schema,
				getCellPositions
			},
			delta
		);

		selectedRow = navigationState.selectedRow;
		if (currentPatternOrderIndex !== navigationState.currentPatternOrderIndex) {
			currentPatternOrderIndex = navigationState.currentPatternOrderIndex;
			discardPendingPlaybackPosition(navigationState.currentPatternOrderIndex);
		}

		const updatedPattern = currentPattern || ensurePatternExists();
		if (updatedPattern) {
			const updatedState = PatternNavigationService.moveColumn(navigationState, {
				patterns,
				patternOrder,
				currentPattern: updatedPattern,
				converter,
				formatter,
				schema,
				getCellPositions
			});
			selectedColumn = updatedState.selectedColumn;
		}
	}

	function moveColumn(delta: number) {
		const pattern = currentPattern || ensurePatternExists();
		if (!pattern) return;

		const state = {
			selectedRow,
			currentPatternOrderIndex,
			selectedColumn
		};
		const context = buildNavigationContext(pattern);
		const overflow = PatternNavigationService.columnOverflow(state, context, delta);
		if (overflow) {
			const landing = overflow === 'next' ? 'first-column' : 'last-column';
			if (tryLeaveEditor(overflow, landing)) return;
		}

		const navigationState = PatternNavigationService.moveColumnByDelta(state, context, delta);

		selectedColumn = navigationState.selectedColumn;
	}

	export function handleKeyDownFromMenu(event: KeyboardEvent) {
		handleKeyDown(event);
	}

	function createShortcutsContext(): PatternKeyboardShortcutsContext {
		const patternId = patternOrder[currentPatternOrderIndex];
		const pattern = findOrCreatePattern(patternId);

		return {
			isPlaying: playbackStore.isPlaying,
			selectedColumn,
			selectedRow,
			currentPatternOrderIndex,
			pattern,
			hasSelection,
			onUndo: () => {
				if (!playbackStore.isPlaying) undoRedoStore.undo();
			},
			onRedo: () => {
				if (!playbackStore.isPlaying) undoRedoStore.redo();
			},
			onCopy: copySelection,
			onCut: cutSelection,
			onPaste: pasteSelection,
			onPasteWithoutErasing: pasteSelectionWithoutErasing,
			onDelete: deleteSelection,
			onSelectAll: (column: number, startRow: number, endRow: number) => {
				selectionStartRow = startRow;
				selectionStartColumn = column;
				selectionEndRow = endRow;
				selectionEndColumn = column;
				draw();
			},
			onSelectProgressive: (
				startRow: number,
				endRow: number,
				startColumn: number,
				endColumn: number
			) => {
				selectionStartRow = startRow;
				selectionStartColumn = startColumn;
				selectionEndRow = endRow;
				selectionEndColumn = endColumn;
				draw();
			},
			onTogglePlayback: () => {
				playbackStore.isPlaying = true;
				togglePlayback();
			},
			onPausePlayback: () => {
				playbackStore.isPlaying = false;
				pausePlayback();
			},
			onMoveRow: moveRow,
			onMoveColumn: moveColumn,
			onLeaveEditor: tryLeaveEditor,
			onSetSelectedRow: setSelectedRow,
			onSetSelectedColumn: (column: number) => {
				selectedColumn = column;
				scrollCursorIntoView();
			},
			onSetCurrentPatternOrderIndex: (index: number) => {
				currentPatternOrderIndex = index;
				selectedRow = 0;
				discardPendingPlaybackPosition(index);
			},
			onClearSelection: () => {
				selectionStartRow = null;
				selectionStartColumn = null;
				selectionEndRow = null;
				selectionEndColumn = null;
				scheduleDraw();
			},
			onSetSelectionAnchor: (row: number, column: number) => {
				selectionStartRow = row;
				selectionStartColumn = column;
			},
			onExtendSelection: (row: number, column: number) => {
				selectionEndRow = row;
				selectionEndColumn = column;
				draw();
			},
			onIncrementFieldValue: (
				delta: number,
				isOctaveIncrement?: boolean,
				keyForPreview?: string
			) => {
				incrementFieldValue(delta, isOctaveIncrement, keyForPreview);
			},
			onSwapChannelLeft: swapChannelLeft,
			onSwapChannelRight: swapChannelRight,
			onInsertPatternRow: insertPatternRow,
			onRemovePatternRow: removePatternRow,
			onToggleSolo: () => {
				const chipIdx = getChipIndex();
				if (chipIdx < 0) return;
				const channelIndex = getChannelIndexAtCursor();
				if (channelIndex < 0) return;
				if (isPlayingSolo()) {
					executeUnmuteAll();
				} else {
					executePlaySolo(chipIdx, channelIndex);
				}
			},
			selectionStartRow,
			selectionStartColumn,
			selectionEndRow,
			selectionEndColumn,
			getPatternRowData,
			navigationContext: {
				patterns,
				patternOrder,
				currentPattern: pattern,
				converter,
				formatter,
				schema,
				getCellPositions
			}
		};
	}

	function isPlayFromRowShortcut(event: KeyboardEvent): boolean {
		const fromEvent = ShortcutString.normalizeForComparison(ShortcutString.fromEvent(event));
		const shortcut = ShortcutString.normalizeForComparison(
			keybindingsStore.getShortcut(ACTION_PLAY_FROM_ROW)
		);
		return fromEvent === shortcut;
	}

	function buildEditingContext(): {
		context: EditingContext;
		fieldInfoBeforeEdit: FieldInfo | null;
	} | null {
		const patternId = patternOrder[currentPatternOrderIndex];
		const pattern = findOrCreatePattern(patternId);
		const rowString = getPatternRowData(pattern, selectedRow);
		const cellPositions = getCellPositions(rowString, selectedRow);
		const segments = textParser ? textParser.parseRowString(rowString, selectedRow) : undefined;
		const context: EditingContext = {
			pattern,
			selectedRow,
			selectedColumn,
			cellPositions,
			segments,
			converter,
			formatter,
			schema,
			instruments,
			tuningTable
		};
		const fieldInfoBeforeEdit = PatternEditingService.getFieldAtCursor(context);
		return { context, fieldInfoBeforeEdit };
	}

	function applyEditingResult(
		editingResult: PatternEditingResult,
		fieldInfoBeforeEdit: FieldInfo | null,
		context: EditingContext,
		previewKey?: string
	): void {
		let finalPattern = editingResult.updatedPattern;
		const didMutate = editingResult.didChange !== false;

		if (didMutate) {
			finalPattern = AutoEnvService.applyAutoEnvelopeIfEligible(
				finalPattern,
				selectedRow,
				fieldInfoBeforeEdit,
				tuningTable,
				autoEnvStore.currentRatio,
				autoEnvStore.enabled
			);

			recordPatternEdit(context.pattern, finalPattern);
			updatePatternInArray(finalPattern);
		}

		if (editingResult.shouldMoveNext) {
			moveColumn(1);
		}

		const shouldPreviewField = fieldEditPreviews(schema, fieldInfoBeforeEdit);
		const previewChannel = fieldInfoBeforeEdit
			? previewChannelForFieldEdit(fieldInfoBeforeEdit)
			: -1;
		if (
			previewKey !== undefined &&
			editingResult.shouldPreview !== false &&
			!playbackStore.isPlaying &&
			shouldPreviewField &&
			previewChannel >= 0 &&
			chipProcessor &&
			'playPreviewRow' in chipProcessor &&
			!pressedKeyChannels.has(previewKey)
		) {
			const previewChipIndex = getChipIndex();
			if (previewChipIndex >= 0) {
				services.audioService.setPreviewActiveForChips(previewChipIndex);
			}
			const processor = chipProcessor as ChipProcessor & PreviewNoteSupport;
			const previewChannelResult = previewService.playFromContext(
				processor,
				finalPattern,
				previewChannel,
				selectedRow,
				schema,
				converter,
				{
					previewFullRow: settingsStore.previewFullRow,
					isGlobalField: fieldInfoBeforeEdit?.isGlobal ?? false
				}
			);
			if (previewChannelResult !== undefined) {
				pressedKeyChannels.set(previewKey, previewChannelResult);
			}
		}

		const step = editorStateStore.step;
		if (step > 0) {
			moveRow(step);
		}

		clearAllCaches();
		draw();
	}

	function handleKeyDown(event: KeyboardEvent) {
		if (isPlayFromRowShortcut(event) && !event.repeat && !isEnterKeyHeld) {
			event.preventDefault();
			isEnterKeyHeld = true;
			playbackStore.isPlaying = true;
			playFromCursor();
			return;
		}

		const shortcutsContext = createShortcutsContext();
		const result = PatternKeyboardShortcutsService.handleKeyDown(event, shortcutsContext);

		if (result.handled) {
			if (result.shouldPreventDefault) {
				event.preventDefault();
			}
			return;
		}

		const selection = window.getSelection();
		if (selection && selection.toString().length > 0) {
			selection.removeAllRanges();
		}

		const built = buildEditingContext();
		if (!built) return;

		const editingResult = PatternEditingService.handleKeyInput(
			built.context,
			event.key,
			event.code
		);

		if (editingResult) {
			event.preventDefault();
			applyEditingResult(editingResult, built.fieldInfoBeforeEdit, built.context, event.key);
		} else if (event.key.length === 1) {
			event.preventDefault();
		}
	}

	$effect(() => {
		const enabled = !!settingsStore.midiInputDeviceId;
		if (!enabled) return;
		const remove = midiService.addNoteListener((midiNote: number, velocity: number) => {
			if (!canvas || document.activeElement !== canvas) return;
			if (velocity === 0) {
				const previewKey = `midi-${midiNote}`;
				const channel = pressedKeyChannels.get(previewKey);
				if (channel !== undefined) {
					if (chipProcessor && 'stopPreviewNote' in chipProcessor) {
						const processor = chipProcessor as ChipProcessor & PreviewNoteSupport;
						previewService.stopNote(processor, channel === -1 ? undefined : channel);
					}
					services.audioService.setPreviewActiveForChips(null);
					pressedKeyChannels.delete(previewKey);
				}
				return;
			}
			const built = buildEditingContext();
			if (!built) return;
			const result = PatternEditingService.handleMidiNote(built.context, midiNote);
			if (result) {
				applyEditingResult(
					result,
					built.fieldInfoBeforeEdit,
					built.context,
					`midi-${midiNote}`
				);
			}
		});
		return remove;
	});

	function stopPreviewForKey(key: string): void {
		const channel = pressedKeyChannels.get(key);
		if (channel === undefined) return;
		if (chipProcessor && 'stopPreviewNote' in chipProcessor) {
			const processor = chipProcessor as ChipProcessor & PreviewNoteSupport;
			previewService.stopNote(processor, channel === -1 ? undefined : channel);
		}
		services.audioService.setPreviewActiveForChips(null);
		pressedKeyChannels.delete(key);
	}

	function releaseAllPressedPreviewNotes(): void {
		if (pressedKeyChannels.size === 0) return;
		if (chipProcessor && 'stopPreviewNote' in chipProcessor) {
			const processor = chipProcessor as ChipProcessor & PreviewNoteSupport;
			previewService.stopNote(processor, undefined);
		}
		services.audioService.setPreviewActiveForChips(null);
		pressedKeyChannels.clear();
	}

	function releaseHeldInputOnFocusLoss(): void {
		releaseAllPressedPreviewNotes();
		if (isEnterKeyHeld) {
			isEnterKeyHeld = false;
			playbackStore.isPlaying = false;
			pausePlayback();
		}
	}

	function handleKeyUp(event: KeyboardEvent) {
		if (isPlayFromRowShortcut(event) && isEnterKeyHeld) {
			isEnterKeyHeld = false;
			playbackStore.isPlaying = false;
			pausePlayback();
			return;
		}

		stopPreviewForKey(event.key);
	}

	function handleCanvasBlur(): void {
		releaseHeldInputOnFocusLoss();
	}

	$effect(() => {
		const onWindowKeyUp = (event: KeyboardEvent) => {
			if (canvas && document.activeElement === canvas) return;
			stopPreviewForKey(event.key);
			if (isPlayFromRowShortcut(event) && isEnterKeyHeld) {
				isEnterKeyHeld = false;
				playbackStore.isPlaying = false;
				pausePlayback();
			}
		};
		window.addEventListener('keyup', onWindowKeyUp);
		return () => window.removeEventListener('keyup', onWindowKeyUp);
	});

	function handleWheel(event: WheelEvent) {
		if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
			return;
		}

		event.preventDefault();
		const delta = patternEditorScrollDelta(event.deltaY);
		if (delta !== 0) moveRow(delta);
	}

	function startAutoScroll(direction: number): void {
		if (autoScrollInterval !== null || direction === 0) return;

		autoScrollDirection = direction;
		autoScrollInterval = window.setInterval(() => {
			moveRow(autoScrollDirection);
			updateSelectionFromPointer(selectionPointerX, selectionPointerY);
		}, 50);
	}

	function stopAutoScroll(): void {
		if (autoScrollInterval !== null) {
			clearInterval(autoScrollInterval);
			autoScrollInterval = null;
			autoScrollDirection = 0;
		}
	}

	function scrollSelectionHorizontally(direction: -1 | 1): void {
		if (!canvas) return;
		const scroller = canvas.closest('[data-song-pattern-scroll]');
		if (!(scroller instanceof HTMLElement)) return;
		const maxScroll = scroller.scrollWidth - scroller.clientWidth;
		const next = nextAutoScrollLeft(
			scroller.scrollLeft,
			maxScroll,
			direction,
			Math.max(12, lineHeight)
		);
		if (Math.abs(next - scroller.scrollLeft) > 0.5) {
			scroller.scrollLeft = next;
		}
		updateSelectionFromPointer(selectionPointerX, selectionPointerY);
	}

	function startAutoScrollX(direction: -1 | 1): void {
		if (autoScrollXInterval !== null) {
			if (autoScrollXDirection === direction) return;
			stopAutoScrollX();
		}
		autoScrollXDirection = direction;
		autoScrollXInterval = window.setInterval(() => {
			scrollSelectionHorizontally(direction);
		}, 50);
	}

	function stopAutoScrollX(): void {
		if (autoScrollXInterval !== null) {
			clearInterval(autoScrollXInterval);
			autoScrollXInterval = null;
		}
	}

	function stopSelectionAutoScroll(): void {
		stopAutoScroll();
		stopAutoScrollX();
	}

	function updateSelectionFromPointer(clientX: number, clientY: number): void {
		if (!canvas || !mouseDownCell || !currentPattern || !renderer || !textParser) return;
		const rect = canvas.getBoundingClientRect();
		const x = Math.min(Math.max(clientX - rect.left, 0), Math.max(0, rect.width - 1));
		const y = Math.min(
			Math.max(clientY - rect.top, lineHeight + 1),
			Math.max(lineHeight + 1, canvasHeight - 1)
		);
		const cell = findCellAtPosition(x, y);
		if (!cell || cell.orderIndex !== currentPatternOrderIndex) return;
		if (isSelecting && selectionEndRow === cell.row && selectionEndColumn === cell.column) {
			return;
		}
		if (!isSelecting) {
			if (cell.row === mouseDownCell.row && cell.column === mouseDownCell.column) return;
			isSelecting = true;
			selectionStartRow = mouseDownCell.row;
			selectionStartColumn = mouseDownCell.column;
		}
		selectionEndRow = cell.row;
		selectionEndColumn = cell.column;
		draw();
	}

	function handleGlobalMouseMove(event: MouseEvent): void {
		selectionPointerX = event.clientX;
		selectionPointerY = event.clientY;
		if (!canvas || !isSelecting) return;

		const rect = canvas.getBoundingClientRect();
		const y = event.clientY - rect.top;

		const scrollMargin = lineHeight * 2;
		const isAboveCanvas = event.clientY < rect.top;
		const isBelowCanvas = event.clientY > rect.bottom;
		const isNearTop = y < lineHeight + scrollMargin;
		const isNearBottom = y > canvasHeight - scrollMargin;

		if (isAboveCanvas || isNearTop) {
			startAutoScroll(-1);
		} else if (isBelowCanvas || isNearBottom) {
			startAutoScroll(1);
		} else {
			stopAutoScroll();
		}

		const scroller = canvas.closest('[data-song-pattern-scroll]');
		if (!(scroller instanceof HTMLElement)) return;
		const direction = horizontalEdgeScrollDirection(
			event.clientX,
			patternScrollViewport(scroller),
			scrollMargin
		);
		if (direction === 0) stopAutoScrollX();
		else startAutoScrollX(direction);
	}

	const COLUMN_HOVER_DELAY_MS = 200;

	let isHoveringLabel = $state(false);
	let columnHover = $state<(PatternColumnTooltip & { x: number; y: number }) | null>(null);
	let columnHoverTarget = '';
	let columnHoverTimer: ReturnType<typeof setTimeout> | null = null;

	function clearColumnHover(): void {
		if (columnHoverTimer !== null) {
			clearTimeout(columnHoverTimer);
			columnHoverTimer = null;
		}
		columnHoverTarget = '';
		columnHover = null;
	}

	$effect(() => () => {
		if (columnHoverTimer !== null) clearTimeout(columnHoverTimer);
	});

	function handleMouseLeave(): void {
		clearColumnHover();
		if (canvas) {
			canvas.style.cursor = 'default';
			isHoveringLabel = false;
		}
	}

	function columnCellAt(
		x: number,
		y: number,
		fields: ReadonlySet<string>
	): {
		pattern: Pattern;
		row: number;
		fieldKey: string;
		charIndex: number;
		rowString: string;
	} | null {
		if (!canvas || !currentPattern || !renderer || !textParser) return null;
		if (y <= lineHeight) return null;
		const visibleRows = getVisibleRows(currentPattern);
		let closestRow: (typeof visibleRows)[0] | null = null;
		let minRowDistance = Infinity;
		for (const row of visibleRows) {
			if (row.isEmpty || row.rowIndex < 0 || row.patternIndex < 0) continue;
			const distance = Math.abs(y - (row.displayIndex * lineHeight + lineHeight / 2));
			if (distance < minRowDistance) {
				minRowDistance = distance;
				closestRow = row;
			}
		}
		if (!closestRow) return null;
		const pattern = patterns.find((item) => item.id === closestRow.patternIndex);
		if (!pattern) return null;
		const rowString = getPatternRowData(pattern, closestRow.rowIndex);
		const positions = getCellPositions(rowString, closestRow.rowIndex);
		const hit = columnHoverFieldAtX(positions, x, Math.round(lineHeight * 0.4), fields);
		if (!hit) return null;
		return {
			pattern,
			row: closestRow.rowIndex,
			fieldKey: hit.fieldKey,
			charIndex: hit.charIndex,
			rowString
		};
	}

	function columnHoverValue(
		pattern: Pattern,
		row: number,
		fieldKey: string,
		charIndex: number,
		rowString: string
	): { value: number; channelLabel: string | null } {
		if (schema.globalFields?.[fieldKey]) {
			const raw = pattern.patternRows[row]?.[fieldKey];
			return { value: typeof raw === 'number' ? raw : 0, channelLabel: null };
		}
		const channelIndex = PatternTemplateParser.calculateChannelIndexForField(
			fieldKey,
			charIndex,
			rowString,
			schema,
			getPatternEffectColumnCounts(pattern),
			projectStore.songs[songIndex]?.virtualChannelMap
		);
		const channel = pattern.channels[channelIndex];
		const raw = channel?.rows[row]?.[fieldKey];
		return {
			value: typeof raw === 'number' ? raw : 0,
			channelLabel: channel?.label ?? null
		};
	}

	function updateColumnHover(clientX: number, clientY: number, x: number, y: number): void {
		const fields = chip.patternColumnHoverFields;
		const tooltipFor = chip.patternColumnTooltip;
		if (!fields || !tooltipFor || mouseDownCell || playbackStore.isPlaying) {
			clearColumnHover();
			return;
		}
		const hit = columnCellAt(x, y, new Set(fields));
		if (!hit) {
			clearColumnHover();
			return;
		}
		const located = columnHoverValue(
			hit.pattern,
			hit.row,
			hit.fieldKey,
			hit.charIndex,
			hit.rowString
		);
		const tip = tooltipFor(hit.fieldKey, located.value, located.channelLabel);
		if (!tip) {
			clearColumnHover();
			return;
		}
		const target = `${hit.pattern.id}:${hit.row}:${hit.fieldKey}:${hit.charIndex}`;
		if (target === columnHoverTarget) {
			if (columnHover) columnHover = { ...columnHover, x: clientX, y: clientY };
			return;
		}
		if (columnHoverTimer !== null) clearTimeout(columnHoverTimer);
		columnHover = null;
		columnHoverTarget = target;
		const origin = { x: clientX, y: clientY };
		columnHoverTimer = setTimeout(() => {
			columnHoverTimer = null;
			if (columnHoverTarget !== target) return;
			columnHover = { ...tip, ...origin };
		}, COLUMN_HOVER_DELAY_MS);
	}

	function handleMouseEnter(event: MouseEvent): void {
		if (canvas) {
			const rect = canvas.getBoundingClientRect();
			const y = event.clientY - rect.top;
			isHoveringLabel = y <= lineHeight;
			canvas.style.cursor = isHoveringLabel ? 'pointer' : 'default';

			if (canFocusOnHover()) {
				canvas.focus();
				const selection = window.getSelection();
				if (selection) {
					selection.removeAllRanges();
				}
				onfocus?.();
			}
		}
	}

	function findCellAtPosition(
		x: number,
		y: number
	): { row: number; column: number; orderIndex: number } | null {
		if (!canvas || !currentPattern || !renderer || !textParser) return null;
		if (y <= lineHeight) return null;

		const visibleRows = getVisibleRows(currentPattern);

		let closestRow: (typeof visibleRows)[0] | null = null;
		let minRowDistance = Infinity;

		for (const row of visibleRows) {
			if (row.isEmpty || row.rowIndex < 0) continue;

			const rowCenterY = row.displayIndex * lineHeight + lineHeight / 2;
			const distance = Math.abs(y - rowCenterY);

			if (distance < minRowDistance) {
				minRowDistance = distance;
				closestRow = row;
			}
		}

		if (!closestRow) return null;

		const pattern = findOrCreatePattern(closestRow.patternIndex);
		const rowString = getPatternRowData(pattern, closestRow.rowIndex);
		const cellPositions = getCellPositions(rowString, closestRow.rowIndex);
		const column = getColumnAtX(cellPositions, x);
		return { row: closestRow.rowIndex, column, orderIndex: closestRow.orderIndex };
	}

	function jumpToOrderRow(orderIndex: number, row: number, column: number): void {
		selectionStartRow = null;
		selectionStartColumn = null;
		selectionEndRow = null;
		selectionEndColumn = null;
		mouseDownCell = null;
		pressOnInactiveEditor = false;
		if (currentPatternOrderIndex !== orderIndex) {
			currentPatternOrderIndex = orderIndex;
			discardPendingPlaybackPosition(orderIndex);
		}
		selectedRow = row;
		selectedColumn = column;
	}

	function handleCanvasMouseDown(event: MouseEvent): void {
		clearColumnHover();
		if (!canvas || !currentPattern || !renderer || !textParser) return;
		if (event.button === 2) return;

		if (
			settingsStore.midiInputDeviceId &&
			midiService.isSupported() &&
			!midiService.hasAccess()
		) {
			midiService.requestAccess();
		}

		const placingCursor = !isActive;
		canvas.focus();
		const selection = window.getSelection();
		if (selection) {
			selection.removeAllRanges();
		}
		onfocus?.();

		const rect = canvas.getBoundingClientRect();
		const x = event.clientX - rect.left;
		const y = event.clientY - rect.top;

		const patternToRender = findOrCreatePattern(currentPattern.id);

		if (y <= lineHeight) {
			const header = getHeaderRowContext(patternToRender);
			if (!header) return;

			const effectControl = renderer.hitTestEffectColumnControl(x, y, header.rowString);
			if (effectControl) {
				changeChannelEffectColumnCount(
					effectControl.channelIndex,
					effectControl.action === 'add' ? 1 : -1
				);
				return;
			}
			const channelPositions = renderer.calculateChannelPositions(header.rowString);

			for (let i = 0; i < channelPositions.length; i++) {
				const channelStart = channelPositions[i];
				const channelEnd =
					i < channelPositions.length - 1 ? channelPositions[i + 1] : canvasWidth;

				if (x >= channelStart && x < channelEnd) {
					const chipIndex = getChipIndex();
					if (chipIndex >= 0) {
						channelMuteStore.toggleChannel(chipIndex, i);
						const isMuted = channelMuteStore.isChannelMuted(chipIndex, i);
						chipProcessor.updateParameter(`channelMute_${i}`, isMuted);
						draw();
					}
					break;
				}
			}
			return;
		}

		const cell = findCellAtPosition(x, y);
		if (!cell) {
			selectionStartRow = null;
			selectionStartColumn = null;
			selectionEndRow = null;
			selectionEndColumn = null;
			mouseDownCell = null;
			draw();
			return;
		}

		if (cell.orderIndex !== currentPatternOrderIndex) {
			if (!playbackStore.isPlaying) {
				jumpToOrderRow(cell.orderIndex, cell.row, cell.column);
			}
			canvas.focus();
			draw();
			return;
		}

		const selectShortcut = keybindingsStore.getShortcut(
			ACTION_SELECT_INSTRUMENT_OR_TABLE_IN_EDITOR
		);
		const rowString = getPatternRowData(patternToRender, cell.row);
		const cellPositions = getCellPositions(rowString, cell.row);
		const cellAtColumn = cellPositions[cell.column];

		if (
			selectShortcut &&
			ShortcutString.matchesMouseEvent(selectShortcut, event) &&
			cellAtColumn
		) {
			if (schema.fields?.instrument && cellAtColumn.fieldKey === 'instrument') {
				const segments = textParser.parseRowString(rowString, cell.row);
				const segment = segments?.find(
					(s) =>
						s.fieldKey === 'instrument' &&
						cellAtColumn.charIndex >= s.start &&
						cellAtColumn.charIndex < s.end
				);
				const instrumentValue = segment
					? rowString.substring(segment.start, segment.end)
					: '';
				const instrumentId = normalizeInstrumentId(instrumentValue);
				if (isValidInstrumentId(instrumentId)) {
					editorStateStore.requestSelectInstrument(instrumentId, schema.chipType);
					event.preventDefault();
					canvas.focus();
					draw();
					return;
				}
			}
			if (schema.fields?.table && cellAtColumn.fieldKey === 'table') {
				const segments = textParser.parseRowString(rowString, cell.row);
				const segment = segments?.find(
					(s) =>
						s.fieldKey === 'table' &&
						cellAtColumn.charIndex >= s.start &&
						cellAtColumn.charIndex < s.end
				);
				const tableValue = segment
					? rowString.substring(segment.start, segment.end).trim().slice(-1)
					: '';
				const tableId = tableDisplayCharToId(tableValue);
				if (tableId >= 0) {
					editorStateStore.requestSelectTable(tableId);
					event.preventDefault();
					canvas.focus();
					draw();
					return;
				}
			}
		}

		if (playbackStore.isPlaying) {
			selectedColumn = cell.column;
			canvas.focus();
			draw();
			return;
		}

		mouseDownCell = { row: cell.row, column: cell.column };
		pressOnInactiveEditor = false;

		if (!placingCursor && event.shiftKey && selectionStartRow !== null) {
			selectionEndRow = cell.row;
			selectionEndColumn = cell.column;
			selectedRow = cell.row;
			selectedColumn = cell.column;
		} else if (placingCursor) {
			selectionStartRow = null;
			selectionStartColumn = null;
			selectionEndRow = null;
			selectionEndColumn = null;
			pressOnInactiveEditor = true;
			window.addEventListener('mousemove', handleGlobalMouseMove);
			window.addEventListener('mouseup', handleCanvasMouseUp);
		} else {
			window.addEventListener('mousemove', handleGlobalMouseMove);
			window.addEventListener('mouseup', handleCanvasMouseUp);
		}

		canvas.focus();
		draw();
	}

	function handleCanvasMouseMove(event: MouseEvent): void {
		if (!canvas) return;

		const rect = canvas.getBoundingClientRect();
		const x = event.clientX - rect.left;
		const y = event.clientY - rect.top;

		updateColumnHover(event.clientX, event.clientY, x, y);

		const wasHoveringLabel = isHoveringLabel;
		isHoveringLabel = y <= lineHeight;

		if (wasHoveringLabel !== isHoveringLabel) {
			canvas.style.cursor = isHoveringLabel ? 'pointer' : 'default';
		}

		if (!currentPattern || !renderer || !textParser) return;
		if (!mouseDownCell || playbackStore.isPlaying) return;

		const cell = findCellAtPosition(x, y);
		if (!cell || cell.orderIndex !== currentPatternOrderIndex) return;

		if (!isSelecting) {
			const movedToDifferentCell =
				cell.row !== mouseDownCell.row || cell.column !== mouseDownCell.column;
			if (movedToDifferentCell) {
				isSelecting = true;
				selectionStartRow = mouseDownCell.row;
				selectionStartColumn = mouseDownCell.column;
				selectionEndRow = cell.row;
				selectionEndColumn = cell.column;
			}
		} else {
			selectionEndRow = cell.row;
			selectionEndColumn = cell.column;
		}
		if (isSelecting) draw();
	}

	function handleCanvasMouseUp(): void {
		stopSelectionAutoScroll();
		window.removeEventListener('mousemove', handleGlobalMouseMove);
		window.removeEventListener('mouseup', handleCanvasMouseUp);
		if (mouseDownCell && !isSelecting) {
			selectionStartRow = null;
			selectionStartColumn = null;
			selectionEndRow = null;
			selectionEndColumn = null;
			selectedRow = mouseDownCell.row;
			selectedColumn = mouseDownCell.column;
		} else if (mouseDownCell && pressOnInactiveEditor) {
			selectedRow = mouseDownCell.row;
			selectedColumn = mouseDownCell.column;
		}
		isSelecting = false;
		mouseDownCell = null;
		pressOnInactiveEditor = false;
		draw();
	}

	function handleContextMenu(event: MouseEvent): void {
		event.preventDefault();

		if (!canvas || !renderer) {
			contextMenuPosition = { x: event.clientX, y: event.clientY };
			return;
		}

		const rect = canvas.getBoundingClientRect();
		const y = event.clientY - rect.top;
		const x = event.clientX - rect.left;

		if (y <= lineHeight && currentPattern) {
			const patternToRender = findOrCreatePattern(currentPattern.id);
			const header = getHeaderRowContext(patternToRender);
			if (header) {
				const channelPositions = renderer.calculateChannelPositions(header.rowString);
				const song = projectStore.songs[songIndex];
				const hwLabels = schema.channelLabels ?? ['A', 'B', 'C'];

				for (let i = 0; i < channelPositions.length; i++) {
					const channelStart = channelPositions[i];
					const channelEnd =
						i < channelPositions.length - 1 ? channelPositions[i + 1] : canvasWidth;
					if (x >= channelStart && x < channelEnd) {
						const hwIndex = getHardwareChannelIndex(
							i,
							hwLabels,
							song?.virtualChannelMap ?? {}
						);
						channelContextMenuHwIndex = hwIndex;
						channelContextMenuVirtualIndex = i;
						channelContextMenuPosition = { x: event.clientX, y: event.clientY };
						return;
					}
				}
			}
		}

		contextMenuPosition = { x: event.clientX, y: event.clientY };
	}

	function closeContextMenu(): void {
		contextMenuPosition = null;
	}

	function closeChannelContextMenu(): void {
		channelContextMenuPosition = null;
	}

	function handleContextMenuAction(data: { action: string }): void {
		closeContextMenu();
		onaction?.(data);
	}

	function applyVirtualChannelChange(result: {
		updatedMap: Record<number, number>;
		updatedPatterns: Pattern[];
		updatedRoles: VirtualChannelRoleMap;
	}): void {
		const song = projectStore.songs[songIndex]!;
		const oldMap = { ...song.virtualChannelMap };
		const oldRoles = cloneVirtualChannelRoles(song.virtualChannelRoles);
		const oldPatterns = patterns;

		song.virtualChannelMap = result.updatedMap;
		song.virtualChannelRoles = result.updatedRoles;
		updatePatterns(result.updatedPatterns);
		projectStore.recordHistory(
			{
				type: 'virtualChannels.update',
				label: 'Update virtual channels',
				affectedDomains: ['virtualChannels', 'patterns'],
				beforeSelection: getCursorPosition(),
				afterSelection: getCursorPosition()
			},
			[
				projectStore.createSetDiff(
					['songs', songIndex, 'virtualChannelMap'],
					oldMap,
					result.updatedMap
				),
				projectStore.createSetDiff(
					['songs', songIndex, 'virtualChannelRoles'],
					oldRoles,
					result.updatedRoles
				),
				projectStore.createSetDiff(
					['patterns', songIndex],
					oldPatterns,
					result.updatedPatterns
				)
			]
		);

		refreshAfterVirtualChannelChange();
	}

	function getChannelIndexAtCursor(): number {
		const patternId = patternOrder[currentPatternOrderIndex];
		const pattern = findOrCreatePattern(patternId);
		if (!pattern) return -1;
		const rowString = getPatternRowData(pattern, selectedRow);
		const cellPositions = getCellPositions(rowString, selectedRow);
		const segments = textParser ? textParser.parseRowString(rowString, selectedRow) : undefined;
		const fieldInfo = PatternFieldDetection.detectFieldAtCursor({
			pattern,
			selectedRow,
			selectedColumn,
			cellPositions,
			segments,
			converter,
			formatter,
			schema
		});
		if (!fieldInfo) return -1;
		if (fieldInfo.channelIndex < 0) return 0;
		return fieldInfo.channelIndex;
	}

	function hardwareLabelsForChip(chipIdx: number): string[] {
		const processor = services.audioService.chipProcessors[chipIdx];
		const fromProcessor = processor?.chip.schema.channelLabels;
		if (fromProcessor && fromProcessor.length > 0) return fromProcessor;
		const fromSong = projectStore.songs[chipIdx]?.getSchema()?.channelLabels;
		if (fromSong && fromSong.length > 0) return fromSong;
		return ['A', 'B', 'C'];
	}

	function channelCountForChip(chipIdx: number): number {
		const hwLabels = hardwareLabelsForChip(chipIdx);
		const patternsForChip = projectStore.patterns[chipIdx] ?? [];
		return channelCountForMute({
			hardwareChannelCount: hwLabels.length,
			virtualChannelMap: projectStore.songs[chipIdx]?.virtualChannelMap,
			patternChannelCounts: patternsForChip.map((pattern) => pattern.channels.length),
			existingMuteCount: channelMuteStore.getAllMuteStates().get(chipIdx)?.length ?? 0
		});
	}

	function chipCountForMute(): number {
		return Math.max(services.audioService.chipProcessors.length, projectStore.songs.length);
	}

	function applyChannelMutePlan(plan: Map<number, boolean[]>): void {
		channelMuteStore.setAll(plan);
		const processors = services.audioService.chipProcessors;
		for (const [chipIdx, mutes] of plan) {
			const processor = processors[chipIdx];
			if (!processor) continue;
			for (let channel = 0; channel < mutes.length; channel++) {
				processor.updateParameter(`channelMute_${channel}`, mutes[channel]);
			}
		}
		if (onChannelMutesChanged) onChannelMutesChanged();
		else draw();
	}

	function isPlayingSolo(): boolean {
		let unmutedCount = 0;
		const chipCount = chipCountForMute();
		for (let chipIdx = 0; chipIdx < chipCount; chipIdx++) {
			const totalChannels = channelCountForChip(chipIdx);
			for (let ch = 0; ch < totalChannels; ch++) {
				if (!channelMuteStore.isChannelMuted(chipIdx, ch)) unmutedCount++;
			}
		}
		return unmutedCount === 1;
	}

	function executePlaySolo(clickedChipIndex: number, soloChannel: number): void {
		if (clickedChipIndex < 0 || soloChannel < 0) return;
		const plan = new Map<number, boolean[]>();
		const chipCount = chipCountForMute();
		for (let chipIdx = 0; chipIdx < chipCount; chipIdx++) {
			const totalChannels = channelCountForChip(chipIdx);
			if (totalChannels <= 0) continue;
			plan.set(
				chipIdx,
				soloChannelMutes(totalChannels, soloChannel, chipIdx === clickedChipIndex)
			);
		}
		applyChannelMutePlan(plan);
	}

	function executeUnmuteAll(): void {
		const plan = new Map<number, boolean[]>();
		const chipCount = chipCountForMute();
		for (let chipIdx = 0; chipIdx < chipCount; chipIdx++) {
			const totalChannels = channelCountForChip(chipIdx);
			if (totalChannels <= 0) continue;
			plan.set(chipIdx, clearedChannelMutes(totalChannels));
		}
		applyChannelMutePlan(plan);
	}

	function handleChannelContextMenuAction(data: { action: string }): void {
		closeChannelContextMenu();
		const song = projectStore.songs[songIndex];
		if (!song) return;

		const hwIndex = channelContextMenuHwIndex;
		const isPlaying = playbackStore.isPlaying;

		if (data.action === 'add_virtual_channel') {
			if (isPlaying || !supportsVirtualChannels()) return;
			const result = VirtualChannelService.addVirtualChannel(song, hwIndex, patterns);
			if (result) applyVirtualChannelChange(result);
		} else if (data.action === 'remove_virtual_channel') {
			if (isPlaying || !supportsVirtualChannels()) return;
			const result = VirtualChannelService.removeVirtualChannel(
				song,
				hwIndex,
				patterns,
				channelContextMenuVirtualIndex
			);
			if (result) {
				applyVirtualChannelChange(result);
			}
		} else if (data.action.startsWith('toggle_virtual_role:')) {
			if (isPlaying || !supportsVirtualChannels()) return;
			const roleId = data.action.slice('toggle_virtual_role:'.length);
			toggleVirtualChannelRoleOnSong(roleId);
		} else if (data.action === 'play_solo') {
			executePlaySolo(getChipIndex(), channelContextMenuVirtualIndex);
		} else if (data.action === 'unmute_all') {
			executeUnmuteAll();
		}
	}

	function supportsVirtualChannels(): boolean {
		return Boolean(chipProcessor && 'sendVirtualChannelConfig' in chipProcessor);
	}

	function getChannelContextMenuItems(): MenuItem[] {
		const song = projectStore.songs[songIndex];
		const hwLabels = schema.channelLabels ?? ['A', 'B', 'C'];
		const hwIndex = channelContextMenuHwIndex;
		const currentCount = clampVirtualChannelCount(song?.virtualChannelMap?.[hwIndex]);
		const hwLabel = hwLabels[hwIndex] ?? '?';
		const effectiveLabels = computeEffectiveChannelLabels(
			hwLabels,
			song?.virtualChannelMap ?? {}
		);
		const clickedLabel = effectiveLabels[channelContextMenuVirtualIndex] ?? hwLabel;
		const isPlaying = playbackStore.isPlaying;
		const canUseVirtualChannels = supportsVirtualChannels();

		const items: MenuItem[] = [
			{
				label: 'Play solo',
				action: 'play_solo'
			},
			{
				label: 'Unmute all',
				action: 'unmute_all'
			}
		];
		if (canUseVirtualChannels) {
			items.push({
				label: `Add virtual channel to ${hwLabel}`,
				action: 'add_virtual_channel',
				disabled: isPlaying || currentCount >= MAX_VIRTUAL_CHANNELS_PER_HARDWARE_CHANNEL
			});
			if (currentCount > 1) {
				items.push({
					label: `Remove virtual channel ${clickedLabel}`,
					action: 'remove_virtual_channel',
					disabled: isPlaying
				});
				const indexInGroup = virtualIndexInClickedGroup(
					hwIndex,
					channelContextMenuVirtualIndex
				);
				const groupRoles = song?.virtualChannelRoles?.[hwIndex] ?? {};
				for (const role of schema.virtualChannelRoles ?? []) {
					const active = groupRoles[indexInGroup] === role.id;
					items.push({
						label: active
							? `Stop using ${clickedLabel} for ${role.label.toLowerCase()}`
							: `Use ${clickedLabel} for ${role.label.toLowerCase()}`,
						action: `toggle_virtual_role:${role.id}`,
						disabled: isPlaying || indexInGroup < 0
					});
				}
			}
		}
		return items;
	}

	function virtualIndexInClickedGroup(hwIndex: number, flatIndex: number): number {
		const song = projectStore.songs[songIndex];
		const groups = getVirtualChannelGroups(
			schema.channelLabels ?? ['A', 'B', 'C'],
			song?.virtualChannelMap ?? {}
		);
		return groups[hwIndex]?.virtualChannelIndices.indexOf(flatIndex) ?? -1;
	}

	function toggleVirtualChannelRoleOnSong(roleId: string): void {
		const song = projectStore.songs[songIndex];
		if (!song) return;
		if (!schema.virtualChannelRoles?.some((role) => role.id === roleId)) return;
		const hwIndex = channelContextMenuHwIndex;
		const indexInGroup = virtualIndexInClickedGroup(hwIndex, channelContextMenuVirtualIndex);
		if (indexInGroup < 0) return;
		const oldRoles = cloneVirtualChannelRoles(song.virtualChannelRoles);
		const nextRoles = toggleVirtualChannelRole(oldRoles, hwIndex, indexInGroup, roleId);
		song.virtualChannelRoles = nextRoles;
		projectStore.recordHistory(
			{
				type: 'virtualChannels.update',
				label: 'Update virtual channel role',
				affectedDomains: ['virtualChannels', 'songs']
			},
			[
				projectStore.createSetDiff(
					['songs', songIndex, 'virtualChannelRoles'],
					oldRoles,
					nextRoles
				)
			]
		);
		sendVirtualChannelConfigToProcessor();
		draw();
	}

	function sendVirtualChannelConfigToProcessor(): void {
		const song = projectStore.songs[songIndex];
		if (!song) return;
		const hwLabels = schema.channelLabels ?? ['A', 'B', 'C'];
		if (chipProcessor && 'sendVirtualChannelConfig' in chipProcessor) {
			(chipProcessor as ChipProcessor & VirtualChannelSupport).sendVirtualChannelConfig(
				song.virtualChannelMap,
				hwLabels.length,
				song.virtualChannelRoles ?? {}
			);
		}
	}

	$effect(() => {
		const song = projectStore.songs[songIndex];
		void song?.virtualChannelMap;
		void song?.virtualChannelRoles;
		void projectStore.songs;
		void chipProcessor;
		untrack(() => {
			sendVirtualChannelConfigToProcessor();
			if (canvas && ctx && fontReady && !document.hidden) draw();
		});
	});

	function createClipboardContext(): ClipboardContext {
		const patternId = patternOrder[currentPatternOrderIndex];
		const pattern = findOrCreatePattern(patternId);

		return {
			pattern,
			selectedRow,
			selectedColumn,
			hasSelection: hasSelection(),
			getSelectionBounds,
			getCellPositions,
			getPatternRowData,
			createEditingContext: (pat: Pattern, row: number, col: number) => {
				const rowString = getPatternRowData(pat, row);
				const cellPositions = getCellPositions(rowString, row);
				const segments = textParser ? textParser.parseRowString(rowString, row) : undefined;

				return {
					pattern: pat,
					selectedRow: row,
					selectedColumn: col,
					cellPositions,
					segments,
					converter,
					formatter,
					schema,
					tuningTable
				};
			},
			tuningTable,
			getOctave: () => editorStateStore.octave,
			converter,
			formatter,
			schema
		};
	}

	function copySelection(): void {
		ClipboardService.copySelection(createClipboardContext());
	}

	function cutSelection(): void {
		const patternId = patternOrder[currentPatternOrderIndex];
		const originalPattern = findOrCreatePattern(patternId);

		ClipboardService.cutSelection(createClipboardContext(), (updatedPattern) => {
			recordBulkPatternEdit(originalPattern, updatedPattern);
			updatePatternInArray(updatedPattern);
		});

		selectionStartRow = null;
		selectionStartColumn = null;
		selectionEndRow = null;
		selectionEndColumn = null;
		clearAllCaches();
		draw();
	}

	function pasteSelection(): void {
		const patternId = patternOrder[currentPatternOrderIndex];
		const originalPattern = findOrCreatePattern(patternId);

		ClipboardService.pasteSelection(createClipboardContext(), (updatedPattern) => {
			recordBulkPatternEdit(originalPattern, updatedPattern);
			updatePatternInArray(updatedPattern);
			clearAllCaches();
			draw();
		});
	}

	function pasteSelectionWithoutErasing(): void {
		const patternId = patternOrder[currentPatternOrderIndex];
		const originalPattern = findOrCreatePattern(patternId);

		ClipboardService.pasteSelectionWithoutErasing(
			createClipboardContext(),
			(updatedPattern) => {
				recordBulkPatternEdit(originalPattern, updatedPattern);
				updatePatternInArray(updatedPattern);
				clearAllCaches();
				draw();
			}
		);
	}

	function createChannelSwapContext(): ChannelSwapContext {
		const clipboardCtx = createClipboardContext();
		return {
			pattern: clipboardCtx.pattern,
			getCellPositions: clipboardCtx.getCellPositions,
			getPatternRowData: clipboardCtx.getPatternRowData,
			createEditingContext: clipboardCtx.createEditingContext,
			converter,
			schema
		};
	}

	function swapChannelLeft(): void {
		const patternId = patternOrder[currentPatternOrderIndex];
		const originalPattern = findOrCreatePattern(patternId);
		const bounds = hasSelection()
			? getSelectionBounds()
			: {
					minRow: selectedRow,
					maxRow: selectedRow,
					minCol: selectedColumn,
					maxCol: selectedColumn
				};
		if (!bounds) return;

		const updatedPattern = ChannelSwapService.swapChannelsLeft(
			originalPattern,
			bounds,
			createChannelSwapContext()
		);
		recordBulkPatternEdit(originalPattern, updatedPattern);
		updatePatternInArray(updatedPattern);
		clearAllCaches();
		draw();
	}

	function swapChannelRight(): void {
		const patternId = patternOrder[currentPatternOrderIndex];
		const originalPattern = findOrCreatePattern(patternId);
		const bounds = hasSelection()
			? getSelectionBounds()
			: {
					minRow: selectedRow,
					maxRow: selectedRow,
					minCol: selectedColumn,
					maxCol: selectedColumn
				};
		if (!bounds) return;

		const updatedPattern = ChannelSwapService.swapChannelsRight(
			originalPattern,
			bounds,
			createChannelSwapContext()
		);
		recordBulkPatternEdit(originalPattern, updatedPattern);
		updatePatternInArray(updatedPattern);
		clearAllCaches();
		draw();
	}

	function deleteSelection(): void {
		const patternId = patternOrder[currentPatternOrderIndex];
		const originalPattern = findOrCreatePattern(patternId);

		const bounds = hasSelection()
			? getSelectionBounds()
			: {
					minRow: selectedRow,
					maxRow: selectedRow,
					minCol: selectedColumn,
					maxCol: selectedColumn
				};
		if (!bounds) return;

		const updatedPattern = ClipboardService.bulkDelete(createClipboardContext(), bounds);
		if (updatedPattern) {
			recordBulkPatternEdit(originalPattern, updatedPattern);
			updatePatternInArray(updatedPattern);
		}

		selectionStartRow = null;
		selectionStartColumn = null;
		selectionEndRow = null;
		selectionEndColumn = null;

		clearAllCaches();
		draw();
	}

	function updateFieldAtPosition(
		pattern: Pattern,
		row: number,
		col: number,
		fieldInfo: any,
		currentValue: string | number | null | Record<string, unknown>,
		delta: number,
		isOctaveIncrement: boolean
	): Pattern {
		const rowString = getPatternRowData(pattern, row);
		const cellPositions = getCellPositions(rowString, row);
		const segments = textParser ? textParser.parseRowString(rowString, row) : undefined;

		const fieldDefinition = PatternValueUpdates.getFieldDefinition(
			{
				pattern,
				selectedRow: row,
				selectedColumn: col,
				cellPositions,
				segments,
				converter,
				formatter,
				schema
			},
			fieldInfo.fieldKey
		);

		let adjustedDelta = delta;
		if (fieldInfo.fieldType === 'note' && isOctaveIncrement) {
			adjustedDelta = delta * 12;
		}

		if (fieldInfo.fieldType === 'note') {
			if (currentValue === null || currentValue === undefined || currentValue === '') {
				return pattern;
			}
			const newValue = PatternValueUpdates.incrementNoteValue(
				currentValue as string,
				adjustedDelta
			);
			return PatternValueUpdates.updateFieldValue(
				{
					pattern,
					selectedRow: row,
					selectedColumn: col,
					cellPositions,
					segments,
					converter,
					formatter,
					schema
				},
				fieldInfo,
				newValue
			);
		} else if (
			fieldInfo.fieldKey === 'envelopeValue' &&
			editorStateStore.envelopeAsNote &&
			tuningTable
		) {
			if (currentValue === null || currentValue === undefined || currentValue === '') {
				return pattern;
			}
			const currentPeriod = currentValue as number;
			const noteIndex = envelopePeriodToNote(currentPeriod, tuningTable);
			if (noteIndex !== null) {
				const semitonesDelta = isOctaveIncrement ? delta * 12 : delta;
				const newNoteIndex = Math.max(
					0,
					Math.min(tuningTable.length - 1, noteIndex + semitonesDelta)
				);
				const newPeriod = noteToEnvelopePeriod(newNoteIndex, tuningTable);
				return PatternValueUpdates.updateFieldValue(
					{
						pattern,
						selectedRow: row,
						selectedColumn: col,
						cellPositions,
						segments,
						converter,
						formatter,
						schema
					},
					fieldInfo,
					newPeriod
				);
			}
			return pattern;
		} else if (EffectField.isEffectField(fieldInfo.fieldKey)) {
			const newValue = PatternValueUpdates.computeIncrementValue(
				fieldInfo,
				currentValue,
				delta,
				isOctaveIncrement,
				fieldDefinition,
				tuningTable,
				editorStateStore.envelopeAsNote
			);
			if (newValue === null) {
				return pattern;
			}
			return PatternValueUpdates.updateFieldValue(
				{
					pattern,
					selectedRow: row,
					selectedColumn: col,
					cellPositions,
					segments,
					converter,
					formatter,
					schema
				},
				fieldInfo,
				newValue
			);
		} else if (
			(fieldInfo.fieldType === 'hex' ||
				fieldInfo.fieldType === 'dec' ||
				fieldInfo.fieldType === 'symbol') &&
			!EffectField.isEffectField(fieldInfo.fieldKey)
		) {
			if (currentValue !== null && typeof currentValue === 'object') {
				return pattern;
			}
			if (
				PatternValueUpdates.isDisplayedAsEmpty(
					currentValue,
					fieldInfo.fieldType,
					fieldDefinition?.length ?? 1,
					fieldDefinition?.allowZeroValue
				)
			) {
				return pattern;
			}
			const newValue = PatternValueUpdates.incrementNumericValue(
				currentValue as number,
				delta,
				fieldInfo.fieldType,
				fieldDefinition?.length,
				fieldDefinition?.allowZeroValue
			);
			return PatternValueUpdates.updateFieldValue(
				{
					pattern,
					selectedRow: row,
					selectedColumn: col,
					cellPositions,
					segments,
					converter,
					formatter,
					schema
				},
				fieldInfo,
				newValue
			);
		} else {
			return pattern;
		}
	}

	function incrementFieldValue(
		delta: number,
		isOctaveIncrement = false,
		keyForPreview?: string
	): void {
		const patternId = patternOrder[currentPatternOrderIndex];
		const originalPattern = findOrCreatePattern(patternId);
		let pattern = originalPattern;

		if (hasSelection()) {
			const bounds = getSelectionBounds();
			if (!bounds) return;

			const { minRow, maxRow, minCol, maxCol } = bounds;

			let hasNotes = false;
			const cellsToUpdate: Array<{ row: number; col: number; fieldInfo: any }> = [];

			for (let row = minRow; row <= maxRow && row < pattern.length; row++) {
				const rowString = getPatternRowData(pattern, row);
				const cellPositions = getCellPositions(rowString, row);
				const segments = textParser ? textParser.parseRowString(rowString, row) : undefined;

				for (let col = minCol; col <= maxCol && col < cellPositions.length; col++) {
					const cell = cellPositions[col];
					if (!cell.fieldKey) continue;

					const fieldInfo = PatternFieldDetection.detectFieldAtCursor({
						pattern,
						selectedRow: row,
						selectedColumn: col,
						cellPositions,
						segments,
						converter,
						formatter,
						schema
					});
					if (!fieldInfo) continue;

					if (fieldInfo.fieldType === 'note') {
						hasNotes = true;
					}

					const shouldInclude =
						fieldInfo.fieldType === 'note' ||
						fieldInfo.fieldType === 'hex' ||
						fieldInfo.fieldType === 'dec' ||
						fieldInfo.fieldType === 'symbol';

					if (shouldInclude) {
						cellsToUpdate.push({ row, col, fieldInfo });
					}
				}
			}

			const filteredCells = hasNotes
				? cellsToUpdate.filter((c) => c.fieldInfo.fieldType === 'note')
				: cellsToUpdate;

			const genericPattern = converter.toGeneric(pattern);
			const updates: GenericFieldUpdate[] = [];

			for (const { row, col, fieldInfo } of filteredCells) {
				const currentValue = PatternValueUpdates.getValueFromGeneric(
					genericPattern,
					row,
					fieldInfo
				);
				const fieldDefinition = PatternValueUpdates.getFieldDefinition(
					{
						pattern,
						selectedRow: row,
						selectedColumn: col,
						cellPositions: [],
						converter,
						formatter,
						schema
					},
					fieldInfo.fieldKey
				);
				const newValue = PatternValueUpdates.computeIncrementValue(
					fieldInfo,
					currentValue,
					delta,
					isOctaveIncrement,
					fieldDefinition,
					tuningTable,
					editorStateStore.envelopeAsNote
				);
				if (newValue !== null) {
					updates.push({ row, fieldInfo, newValue });
				}
			}

			PatternValueUpdates.applyUpdatesToGeneric(genericPattern, updates);
			pattern = converter.fromGeneric(genericPattern);

			recordBulkPatternEdit(originalPattern, pattern);
			updatePatternInArray(pattern);
		} else {
			const rowString = getPatternRowData(pattern, selectedRow);
			const cellPositions = getCellPositions(rowString, selectedRow);
			const segments = textParser
				? textParser.parseRowString(rowString, selectedRow)
				: undefined;

			const fieldInfo = PatternFieldDetection.detectFieldAtCursor({
				pattern,
				selectedRow,
				selectedColumn,
				cellPositions,
				segments,
				converter,
				formatter,
				schema
			});

			if (!fieldInfo) return;

			const currentValue = PatternValueUpdates.getFieldValue(
				{
					pattern,
					selectedRow,
					selectedColumn,
					cellPositions,
					segments,
					converter,
					formatter,
					schema
				},
				fieldInfo
			);

			const updatedPattern = updateFieldAtPosition(
				pattern,
				selectedRow,
				selectedColumn,
				fieldInfo,
				currentValue,
				delta,
				isOctaveIncrement
			);

			const finalPattern = AutoEnvService.applyAutoEnvelopeIfEligible(
				updatedPattern,
				selectedRow,
				fieldInfo,
				tuningTable,
				autoEnvStore.currentRatio,
				autoEnvStore.enabled
			);

			recordPatternEdit(pattern, finalPattern);
			updatePatternInArray(finalPattern);

			const previewChannel = previewChannelForFieldEdit(fieldInfo);
			const shouldPreview =
				keyForPreview === undefined &&
				!playbackStore.isPlaying &&
				fieldEditPreviews(schema, fieldInfo);
			if (shouldPreview && chipProcessor && 'playPreviewRow' in chipProcessor) {
				const previewChipIndex = getChipIndex();
				if (previewChipIndex >= 0) {
					services.audioService.setPreviewActiveForChips(previewChipIndex);
				}
				const processor = chipProcessor as ChipProcessor & PreviewNoteSupport;
				previewService.playFromContext(
					processor,
					finalPattern,
					previewChannel,
					selectedRow,
					schema,
					converter,
					{
						previewFullRow: settingsStore.previewFullRow,
						isGlobalField: fieldInfo.isGlobal ?? false
					}
				);
			}
		}

		clearAllCaches();
		draw();
	}

	function updateSize() {
		if (containerDiv) {
			const availableHeight = containerDiv.clientHeight;
			const gap = 8;

			canvasHeight = Math.max(
				PATTERN_EDITOR_CONSTANTS.MIN_CANVAS_HEIGHT,
				availableHeight - gap
			);
		} else {
			canvasHeight = Math.max(
				PATTERN_EDITOR_CONSTANTS.MIN_CANVAS_HEIGHT,
				window.innerHeight - PATTERN_EDITOR_CONSTANTS.CANVAS_TOP_MARGIN
			);
		}

		if (ctx && currentPattern) {
			const rowString = getPatternRowData(currentPattern, 0);
			const width = ctx.measureText(rowString).width;
			canvasWidth = width + PATTERN_EDITOR_CONSTANTS.CANVAS_PADDING;
		} else {
			canvasWidth = PATTERN_EDITOR_CONSTANTS.DEFAULT_CANVAS_WIDTH;
		}
	}

	let lastDrawnRow = -1;
	let lastDrawnColumn = -1;
	let lastDrawnPatternId = -1;
	let lastDrawnOrderIndex = -1;
	let lastPatternOrderLength = -1;
	let lastPatternsLength = -1;
	let lastDrawnPatternLength = -1;
	let lastCanvasWidth = -1;
	let lastCanvasHeight = -1;
	let lastFontSize = -1;
	let lastFontFamily = '';
	let lastChannelSeparatorWidth = -1;
	let lastSelectionStyle: 'inverted' | 'filled' = 'inverted';
	let lastEmptyNoteAlignment: 'center' | 'baseline' = 'center';
	let lastChannelCount = -1;
	let lastChipType = '';
	let needsSetup = true;

	function resetEditorSelectionState(): void {
		selectedColumn = 0;
		selectionStartRow = null;
		selectionStartColumn = null;
		selectionEndRow = null;
		selectionEndColumn = null;
		isSelecting = false;
		mouseDownCell = null;
		pressOnInactiveEditor = false;
	}

	$effect(() => {
		if (!canvas) return;

		const chipType = chip.type;
		const currentPatternLength = currentPattern?.length ?? -1;
		const currentChannelCount = currentPattern?.channels?.length ?? -1;
		const fontSizeChanged = fontSize !== lastFontSize;
		const fontFamilyChanged = fontFamily !== lastFontFamily;
		const channelSeparatorWidthChanged = channelSeparatorWidth !== lastChannelSeparatorWidth;
		const selectionStyleChanged = selectionStyle !== lastSelectionStyle;
		const emptyNoteAlignmentChanged = emptyNoteAlignment !== lastEmptyNoteAlignment;
		const chipTypeChanged = chipType !== lastChipType;

		if (chipTypeChanged) {
			clearAllCaches();
			resetEditorSelectionState();
			needsSetup = true;
		}

		if (needsSetup || !ctx || chipTypeChanged) {
			ctx = canvas.getContext('2d')!;
			const ready = setupCanvas();
			needsSetup = false;
			if (ready && !document.hidden) draw();
			lastDrawnRow = selectedRow;
			lastDrawnColumn = selectedColumn;
			lastDrawnPatternId = currentPattern?.id ?? -1;
			lastDrawnOrderIndex = currentPatternOrderIndex;
			lastPatternOrderLength = patternOrder.length;
			lastPatternsLength = patterns.length;
			lastDrawnPatternLength = currentPatternLength;
			lastCanvasWidth = canvasWidth;
			lastCanvasHeight = canvasHeight;
			lastFontSize = fontSize;
			lastFontFamily = fontFamily;
			lastChannelSeparatorWidth = channelSeparatorWidth;
			lastSelectionStyle = selectionStyle;
			lastEmptyNoteAlignment = emptyNoteAlignment;
			lastChannelCount = currentChannelCount;
			lastChipType = chipType;
			requestAnimationFrame(() => {
				if (ctx && canvas && !document.hidden) {
					updateSize();
					const ready = setupCanvas();
					if (ready) draw();
				}
			});
			return;
		}

		if (
			fontSizeChanged ||
			fontFamilyChanged ||
			channelSeparatorWidthChanged ||
			selectionStyleChanged ||
			emptyNoteAlignmentChanged
		) {
			clearAllCaches();
			const ready = setupCanvas();
			if (ready && !document.hidden) draw();
			lastFontSize = fontSize;
			lastFontFamily = fontFamily;
			lastChannelSeparatorWidth = channelSeparatorWidth;
			lastSelectionStyle = selectionStyle;
			lastEmptyNoteAlignment = emptyNoteAlignment;
			lastCanvasWidth = canvasWidth;
			lastCanvasHeight = canvasHeight;
			return;
		}

		const patternChanged = (currentPattern?.id ?? -1) !== lastDrawnPatternId;
		const patternLengthChanged = currentPatternLength !== lastDrawnPatternLength;
		const channelCountChanged = currentChannelCount !== lastChannelCount;
		const sizeChanged = canvasWidth !== lastCanvasWidth || canvasHeight !== lastCanvasHeight;
		const rowChanged = selectedRow !== lastDrawnRow;
		const columnChanged = selectedColumn !== lastDrawnColumn;
		const orderChanged =
			currentPatternOrderIndex !== lastDrawnOrderIndex ||
			patternOrder.length !== lastPatternOrderLength ||
			patterns.length !== lastPatternsLength;

		if (sizeChanged || channelCountChanged) {
			clearAllCaches();
			updateSize();
			setupCanvas();
			lastCanvasWidth = canvasWidth;
			lastCanvasHeight = canvasHeight;
			if (channelCountChanged) {
				lastChannelCount = currentChannelCount;
				sendVirtualChannelConfigToProcessor();
			}
		}

		if (
			rowChanged ||
			columnChanged ||
			orderChanged ||
			patternChanged ||
			patternLengthChanged ||
			sizeChanged ||
			channelCountChanged
		) {
			if (fontReady && patternEditorIsShown()) {
				if (
					(rowChanged || columnChanged) &&
					!orderChanged &&
					!patternChanged &&
					!sizeChanged
				) {
					scheduleDraw();
				} else {
					draw();
				}
			}
			lastDrawnRow = selectedRow;
			lastDrawnColumn = selectedColumn;
			lastDrawnPatternId = currentPattern?.id ?? -1;
			lastDrawnOrderIndex = currentPatternOrderIndex;
			lastPatternOrderLength = patternOrder.length;
			lastPatternsLength = patterns.length;
			lastDrawnPatternLength = currentPatternLength;
		}
	});

	$effect(() => {
		const handleResize = () => {
			if (document.hidden) return;
			updateSize();
			if (setupCanvas()) draw();
		};

		const handleVisibilityChange = () => {
			if (!document.hidden) {
				syncPlaybackFollowFromWorklet();
				updateSize();
				if (setupCanvas()) draw();
			}
		};

		window.addEventListener('resize', handleResize);
		window.addEventListener('focus', handleVisibilityChange);
		document.addEventListener('visibilitychange', handleVisibilityChange);

		return () => {
			window.removeEventListener('resize', handleResize);
			window.removeEventListener('focus', handleVisibilityChange);
			document.removeEventListener('visibilitychange', handleVisibilityChange);
		};
	});

	$effect(() => {
		if (!containerDiv) return;

		let rafId: number | null = null;
		const resizeObserver = new ResizeObserver(() => {
			if (containerDiv.clientHeight <= 0) return;
			if (rafId !== null) return;
			rafId = requestAnimationFrame(() => {
				rafId = null;
				if (!document.hidden) {
					updateSize();
					if (setupCanvas()) draw();
				}
			});
		});

		resizeObserver.observe(containerDiv);

		return () => {
			if (rafId !== null) cancelAnimationFrame(rafId);
			resizeObserver.disconnect();
		};
	});

	let lastPatternOrderIndexFromPlayback = currentPatternOrderIndex;

	function applyPendingPlaybackPosition(): boolean {
		if (playbackRafId !== null) {
			cancelAnimationFrame(playbackRafId);
			playbackRafId = null;
		}
		const pending = pendingPlaybackPosition;
		pendingPlaybackPosition = null;
		if (!pending || !services.audioService.playing) return false;
		if (pending.timestamp < playbackStartTime) return false;
		if (!orderIndexGate.consume(pending.orderIndex)) return false;

		selectedRow = pending.row;
		if (pending.orderIndex !== undefined && services.audioService.getPlayPatternId() === null) {
			currentPatternOrderIndex = pending.orderIndex;
			lastPatternOrderIndexFromPlayback = pending.orderIndex;
		}
		return true;
	}

	function syncPlaybackFollowFromWorklet(): void {
		if (!playbackStore.isPlaying) return;
		applyPendingPlaybackPosition();
	}

	$effect(() => {
		return () => {
			playbackSeekScheduler.cancel();
			if (pendingDrawRaf !== null) {
				cancelAnimationFrame(pendingDrawRaf);
				pendingDrawRaf = null;
			}
		};
	});

	$effect(() => {
		if (!playbackStore.isPlaying) {
			lastPatternOrderIndexFromPlayback = currentPatternOrderIndex;
			playbackSeekScheduler.cancel();
			return;
		}
		if (currentPatternOrderIndex === lastPatternOrderIndexFromPlayback) {
			return;
		}
		const indexToApply = currentPatternOrderIndex;
		discardPendingPlaybackPosition(indexToApply);
		selectedRow = 0;
		lastPatternOrderIndexFromPlayback = indexToApply;
		if (isPlaybackMaster) {
			playbackSeekScheduler.schedule();
		}
	});

	export function markPatternChangeFromUser(selectedIndex?: number, immediate = true): void {
		const index = selectedIndex ?? currentPatternOrderIndex;
		discardPendingPlaybackPosition(index);
		lastPatternOrderIndexFromPlayback = index;
		if (!isPlaybackMaster || !playbackStore.isPlaying) return;
		if (immediate) {
			playbackSeekScheduler.flush();
			return;
		}
		playbackSeekScheduler.schedule();
	}

	$effect(() => {
		if (!chipProcessor) return;

		const currentPatterns = patterns;
		const currentPatternOrder = patternOrder;

		const handlePatternUpdate = (
			currentRow: number,
			currentPatternOrderIndexUpdate?: number
		) => {
			if (!services.audioService.playing) return;
			if (!isPlaybackMaster) return;
			if (!orderIndexGate.allows(currentPatternOrderIndexUpdate)) return;

			pendingPlaybackPosition = {
				row: currentRow,
				orderIndex: currentPatternOrderIndexUpdate,
				timestamp: performance.now()
			};

			if (playbackRafId === null) {
				playbackRafId = requestAnimationFrame(() => {
					playbackRafId = null;
					const pending = pendingPlaybackPosition;
					if (!pending) return;

					if (settingsStore.debugMode) {
						const orderIdx =
							pending.orderIndex !== undefined
								? pending.orderIndex
								: currentPatternOrderIndex;
						const patternId = currentPatternOrder[orderIdx];
						const pattern = currentPatterns.find((p) => p.id === patternId);
						if (pattern) {
							const rowString = getPatternRowData(pattern, pending.row, {
								debug: true
							});
							console.log(`  ▶ ${rowString}`);
						}
					}

					applyPendingPlaybackPosition();
				});
			}
		};

		const handlePatternRequest = (requestedOrderIndex: number) => {
			const latestPatterns = patterns;
			const playPatternId = services.audioService.getPlayPatternId();
			const patternId =
				playPatternId !== null ? playPatternId : patternOrder[requestedOrderIndex];

			if (
				playPatternId !== null ||
				(requestedOrderIndex >= 0 && requestedOrderIndex < patternOrder.length)
			) {
				const requestedPattern =
					latestPatterns.find((p) => p.id === patternId) ||
					createEmptyPatternForSong(patternId);

				chipProcessor.sendRequestedPattern(
					requestedPattern,
					playPatternId !== null ? 0 : requestedOrderIndex
				);
			}
		};

		chipProcessor.setCallbacks(handlePatternUpdate, handlePatternRequest);
	});
</script>

<div bind:this={containerDiv} class="flex h-full flex-col gap-2">
	<div
		class="relative flex transition-opacity duration-150"
		class:opacity-0={!fontReady}
		class:pointer-events-none={!fontReady}
		style="max-height: {canvasHeight}px">
		<canvas
			bind:this={canvas}
			tabindex="0"
			onkeydown={handleKeyDown}
			onkeyup={handleKeyUp}
			onblur={handleCanvasBlur}
			onwheel={handleWheel}
			onmouseenter={handleMouseEnter}
			onmouseleave={handleMouseLeave}
			onmousedown={handleCanvasMouseDown}
			onmousemove={handleCanvasMouseMove}
			onmouseup={handleCanvasMouseUp}
			oncontextmenu={handleContextMenu}
			class="focus:border-opacity-50 border-pattern-empty focus:border-pattern-text block border transition-colors duration-150 focus:outline-none">
		</canvas>
		<canvas
			bind:this={levelStripCanvas}
			class="pointer-events-none absolute left-px z-[1]"
			style="top: calc({lineHeight}px + 1px); width: {canvasWidth}px; height: {CHANNEL_LEVEL_STRIP_HEIGHT}px;">
		</canvas>

		<InstrumentMacroHoverTooltip
			visible={columnHover !== null}
			x={columnHover?.x ?? 0}
			y={columnHover?.y ?? 0}
			label={columnHover?.label ?? ''}
			accentColor={columnHover?.accentColor}
			rich={columnHover?.rich ?? null} />

		<ContextMenu
			position={contextMenuPosition}
			items={editContextMenuItems}
			onAction={handleContextMenuAction}
			onClose={closeContextMenu} />

		<ContextMenu
			position={channelContextMenuPosition}
			items={getChannelContextMenuItems()}
			onAction={handleChannelContextMenuAction}
			onClose={closeChannelContextMenu} />
	</div>
</div>
