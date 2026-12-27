<script lang="ts">
	import type { Pattern } from '../../models/song';
	import { getPatternOrderColors } from '../../utils/pattern-order-colors';
	import { untrack } from 'svelte';
	import { setupCanvas as setupCanvasUtil } from '../../utils/canvas-utils';
	import { PatternService } from '../../services/pattern/pattern-service';
	import { PatternOrderRenderer } from '../../ui-rendering/pattern-order-renderer';
	import { playbackStore } from '../../stores/playback.svelte';
	import { themeService } from '../../services/theme/theme-service';
	import { settingsStore } from '../../stores/settings.svelte';
	import IconCarbonUnlink from '~icons/carbon/unlink';
	import IconCarbonCopy from '~icons/carbon/copy';
	import IconCarbonSubtract from '~icons/carbon/subtract';
	import IconCarbonAdd from '~icons/carbon/add';
	import PatternOrderButton from './PatternOrderButton.svelte';
	import { ContextMenu } from '../Menu';
	import type { MenuItem } from '../Menu/types';
	import { open } from '../../services/modal/modal-service';
	import ColorPickerModal from '../Modal/ColorPickerModal.svelte';
	import { projectStore } from '../../stores/project.svelte';
	import type { ProjectDiff } from '../../models/history';
	import { gridTouchGestures, type PointerPosition } from '../../utils/grid-touch-gestures';
	import { clampStripScroll, scrollStripTo } from '../../utils/order-strip-scroll';
	import { PATTERN_EDITOR_CONSTANTS } from './types';

	interface Props {
		songIndex?: number;
		laneCount?: number;
		isActive?: boolean;
		currentPatternOrderIndex: number;
		selectedRow: number;
		lineHeight?: number;
		/** Shows a strip from left to right instead of a column. */
		horizontal?: boolean;
		onActivate?: () => void;
		onPatternSelect?: (index: number, immediate?: boolean) => void;
		onMakeUnique?: (index: number) => void;
		onPatternOrderEdited?: () => void;
	}

	let {
		currentPatternOrderIndex = $bindable(),
		selectedRow = $bindable(),
		songIndex = 0,
		laneCount = 1,
		isActive = true,
		horizontal = false,
		onActivate,
		onPatternSelect,
		onMakeUnique,
		onPatternOrderEdited
	}: Props = $props();

	const independent = $derived(projectStore.independentOrders);
	const order = {
		get patternOrder() { return projectStore.orderForSong(songIndex).patternOrder; },
		set patternOrder(value: number[]) { projectStore.setSongOrderField(songIndex, 'patternOrder', value); },
		get loopPointId() { return projectStore.orderForSong(songIndex).loopPointId; },
		set loopPointId(value: number) { projectStore.setSongOrderField(songIndex, 'loopPointId', value); },
		get patternOrderColors() { return projectStore.orderForSong(songIndex).patternOrderColors; },
		set patternOrderColors(value: Record<number, string>) {
			projectStore.setSongOrderField(songIndex, 'patternOrderColors', value);
		}
	};
	const patternOrder = $derived(order.patternOrder);
	const patternOrderColors = $derived(order.patternOrderColors);
	const loopPointId = $derived(order.loopPointId);
	const lanePatterns = $derived(
		independent ? [projectStore.patterns[songIndex] ?? []] : projectStore.patterns
	);
	const laneSongs = $derived(independent ? [projectStore.songs[songIndex]] : projectStore.songs);
	const orderPath = (key: string) => independent ? ['songs', songIndex, 'sequence', key] : [key];
	function updateLanePatterns(index: number, patterns: Pattern[]): void {
		projectStore.updatePatterns(independent ? songIndex : index, patterns);
	}

	const patternsRecord = $derived.by(() => {
		const record: Record<number, Pattern> = {};
		for (const songPatterns of lanePatterns) {
			for (const pattern of songPatterns) {
				record[pattern.id] = pattern;
			}
		}
		return record;
	});

	const MAX_FONT_SIZE = 20;
	/** Leaves room for the loop marker at the left edge. */
	const CELL_TEXT_MARGIN = 4;
	const cellWidth = $derived(horizontal ? 36 : 32);
	const cellHeight = $derived(horizontal ? 34 : 28);
	/** The size of a cell in the direction of the list. */
	const cellLength = $derived(horizontal ? cellWidth : cellHeight);
	const fontSize = $derived(Math.min(settingsStore.patternEditorFontSize, MAX_FONT_SIZE));
	const fontFamily = $derived(settingsStore.patternEditorFontFamily);
	const isLane = $derived(laneCount > 1);
	const PADDING = 12;
	const padding = $derived(horizontal || (isLane && songIndex > 0) ? 0 : PADDING);
	const FADE_HEIGHT = 30;
	const BUTTON_SIZE = 22;
	const BUTTON_SPACING = 2;
	const BUTTON_COLUMN_WIDTH = BUTTON_SIZE;

	let containerDiv: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let ctx: CanvasRenderingContext2D;
	/** The visible size in the direction of the list. */
	let trackLength = $state(PATTERN_EDITOR_CONSTANTS.DEFAULT_CANVAS_HEIGHT);
	const laneWidth = $derived(padding + (horizontal ? cellHeight : cellWidth));
	const lanesAfter = $derived(isLane ? laneCount - 1 - songIndex : 0);
	const canvasWidth = $derived(
		horizontal
			? trackLength
			: lanesAfter > 0
				? laneWidth
				: laneWidth + BUTTON_SPACING + BUTTON_COLUMN_WIDTH + PADDING
	);
	const canvasHeight = $derived(horizontal ? cellHeight : trackLength);

	let stripScroll = $state(0);
	const strip = $derived({ length: trackLength, cellLength, count: patternOrder.length });
	/** The middle of the first position. A column keeps the current position in its middle. */
	const trackStart = $derived(
		horizontal
			? cellLength / 2 - stripScroll
			: trackLength / 2 - currentPatternOrderIndex * cellLength
	);

	$effect(() => {
		if (!horizontal) return;
		const index = currentPatternOrderIndex;
		const target = strip;
		// Starting a song brings back a position that was swiped away.
		playbackStore.isPlaying;
		stripScroll = untrack(() => scrollStripTo(stripScroll, index, target));
	});

	let COLORS = $state(getPatternOrderColors());
	let FONTS = $derived.by(() => {
		const family = fontFamily;
		const isGeneric = family === 'monospace' || family === 'sans-serif';
		const fontStack = isGeneric ? family : `"${family}"`;
		return {
			mono: `${fontStack}, monospace`,
			sans: `${fontStack}, sans-serif`
		};
	});
	let renderer: PatternOrderRenderer | null = null;

	let lastDrawnOrderIndex = -1;
	let lastPatternOrderLength = -1;
	let lastLoopPointId = -1;
	let lastHoveredIndex: number | null = null;
	let lastTrackLength = -1;
	let needsSetup = true;

	$effect(() => {
		if (!canvas) return;

		const orderIndex = currentPatternOrderIndex;
		const orderLength = patternOrder.length;
		const loopId = loopPointId;
		const length = trackLength;
		const hover = hoveredIndex;
		projectStore.songs.length;
		patternsRecord;
		patternOrderColors;
		stripScroll;
		isActive;

		if (needsSetup || !ctx) {
			ctx = canvas.getContext('2d')!;
			setupCanvas();
			needsSetup = false;
			lastDrawnOrderIndex = orderIndex;
			lastPatternOrderLength = orderLength;
			lastLoopPointId = loopId;
			lastTrackLength = length;
			lastHoveredIndex = hover;
			draw();
			return;
		}

		const sizeChanged = length !== lastTrackLength;
		const orderChanged =
			orderIndex !== lastDrawnOrderIndex ||
			orderLength !== lastPatternOrderLength ||
			sizeChanged ||
			loopId !== lastLoopPointId;

		if (sizeChanged) {
			setupCanvas();
		}

		lastDrawnOrderIndex = orderIndex;
		lastPatternOrderLength = orderLength;
		lastLoopPointId = loopId;
		lastTrackLength = length;
		lastHoveredIndex = hover;
		draw();

		if (orderChanged && lastPointer !== null && !isDragging) {
			updateCursor(lastPointer);
		}
	});

	$effect(() => {
		if (isActive) return;
		editingPatternIndex = null;
		editingPatternValue = '';
	});

	/** Wide fonts get smaller, so that two digits fit in a cell. */
	function fitFontSize(): number {
		const available = cellWidth - 2 * CELL_TEXT_MARGIN;
		const { width } = ctx.measureText('00');
		return width > available ? Math.floor((fontSize * available) / width) : fontSize;
	}

	function setupCanvas(): void {
		setupCanvasUtil({
			canvas,
			ctx,
			width: canvasWidth,
			height: canvasHeight,
			fontSize,
			fonts: FONTS,
			textAlign: 'center',
			textBaseline: 'middle'
		});

		const fittedFontSize = fitFontSize();
		ctx.font = `${fittedFontSize}px ${FONTS.mono}`;

		renderer = new PatternOrderRenderer({
			ctx,
			colors: COLORS,
			fonts: FONTS,
			canvasWidth,
			canvasHeight,
			fontSize: fittedFontSize,
			cellWidth,
			cellHeight,
			padding,
			horizontal
		});
	}

	function updateSize(): void {
		if (!containerDiv || containerDiv.clientHeight <= 0) return;

		trackLength = horizontal
			? containerDiv.clientWidth
			: Math.max(PATTERN_EDITOR_CONSTANTS.MIN_CANVAS_HEIGHT, containerDiv.clientHeight);
	}

	$effect(() => {
		if (!containerDiv) return;

		updateSize();

		const resizeObserver = new ResizeObserver(() => {
			updateSize();
		});

		resizeObserver.observe(containerDiv);

		return () => {
			resizeObserver.disconnect();
		};
	});

	$effect(() => {
		const unsubscribe = themeService.onColorChange(() => {
			COLORS = getPatternOrderColors();
			if (ctx && canvas) {
				setupCanvas();
				draw();
			}
		});
		return unsubscribe;
	});

	$effect(() => {
		const family = fontFamily;
		FONTS;
		if (!ctx || !canvas) return;

		setupCanvas();
		draw();

		if (!family || family === 'monospace' || family === 'sans-serif') return;

		const fontSpec = `${fontSize}px "${family}"`;
		if (document.fonts.check(fontSpec)) return;

		let cancelled = false;
		document.fonts
			.load(fontSpec)
			.then(() => {
				if (cancelled || !ctx || !canvas) return;
				setupCanvas();
				draw();
			})
			.catch(() => {});

		return () => {
			cancelled = true;
		};
	});

	function shiftColorsAfterRemove(removedIndex: number): void {
		const next: Record<number, string> = {};
		for (const key of Object.keys(patternOrderColors).map(Number)) {
			if (key < removedIndex) next[key] = patternOrderColors[key];
			else if (key > removedIndex) next[key - 1] = patternOrderColors[key];
		}
		order.patternOrderColors = next;
	}

	function shiftColorsAfterAdd(insertedIndex: number): void {
		const next: Record<number, string> = {};
		for (const key of Object.keys(patternOrderColors).map(Number)) {
			if (key < insertedIndex) next[key] = patternOrderColors[key];
			else next[key + 1] = patternOrderColors[key];
		}
		order.patternOrderColors = next;
	}

	function moveColor(fromIndex: number, toIndex: number): void {
		if (fromIndex === toIndex) return;
		const saved = patternOrderColors[fromIndex];
		const next: Record<number, string> = {};
		for (const key of Object.keys(patternOrderColors).map(Number)) {
			if (key === fromIndex) continue;
			let target = key;
			if (fromIndex < toIndex) {
				if (key > fromIndex && key <= toIndex) target = key - 1;
			} else {
				if (key >= toIndex && key < fromIndex) target = key + 1;
			}
			next[target] = patternOrderColors[key];
		}
		if (saved !== undefined) next[toIndex] = saved;
		order.patternOrderColors = next;
	}

	function adjustLoopPointAfterRemove(removedIndex: number, newLength: number): void {
		const lp = order.loopPointId;
		if (lp < removedIndex) return;
		if (lp > removedIndex) {
			order.loopPointId = lp - 1;
			return;
		}
		order.loopPointId = Math.min(removedIndex, Math.max(0, newLength - 1));
	}

	function adjustLoopPointAfterAdd(insertedIndex: number): void {
		if (order.loopPointId >= insertedIndex) {
			order.loopPointId++;
		}
	}

	function adjustLoopPointAfterMove(fromIndex: number, toIndex: number): void {
		if (fromIndex === toIndex) return;
		const lp = order.loopPointId;
		if (lp === fromIndex) {
			order.loopPointId = toIndex;
			return;
		}
		if (fromIndex < toIndex) {
			if (lp > fromIndex && lp <= toIndex) order.loopPointId = lp - 1;
		} else if (lp >= toIndex && lp < fromIndex) {
			order.loopPointId = lp + 1;
		}
	}

	function recordPatternOrderHistory(
		type:
			| 'patternOrder.add'
			| 'patternOrder.remove'
			| 'patternOrder.move'
			| 'patternOrder.setPatternId'
			| 'patternOrder.clone'
			| 'patternOrder.makeUnique'
			| 'patternOrder.loopPoint'
			| 'patternOrder.color',
		label: string,
		before: {
			patterns?: Pattern[][];
			patternOrder?: number[];
			loopPointId?: number;
			patternOrderColors?: Record<number, string>;
		}
	) {
		const diffs: ProjectDiff[] = [];
		if (before.patterns) {
			diffs.push(...projectStore.diffPatterns(before.patterns));
		}
		if (before.patternOrder) {
			diffs.push(
				projectStore.createSetDiff(orderPath('patternOrder'), before.patternOrder, order.patternOrder)
			);
		}
		if (before.loopPointId !== undefined) {
			diffs.push(
				projectStore.createSetDiff(orderPath('loopPointId'), before.loopPointId, order.loopPointId)
			);
		}
		if (before.patternOrderColors) {
			diffs.push(
				projectStore.createSetDiff(
					orderPath('patternOrderColors'),
					before.patternOrderColors,
					order.patternOrderColors
				)
			);
		}
		return projectStore.recordHistory({ type, label, affectedDomains: independent ? ['patterns', 'patternOrder', 'songs'] : ['patterns', 'patternOrder'] }, diffs);
	}

	function getVisibleRange() {
		if (horizontal) {
			return {
				startIndex: Math.floor(stripScroll / cellLength),
				endIndex: Math.min(
					patternOrder.length - 1,
					Math.ceil((stripScroll + trackLength) / cellLength) - 1
				)
			};
		}
		const visibleCount = Math.floor(canvasHeight / cellHeight);
		const halfVisible = Math.floor(visibleCount / 2);
		const startIndex = Math.max(0, currentPatternOrderIndex - halfVisible);

		const idealEndIndex = currentPatternOrderIndex + halfVisible;
		const endIndex = Math.min(patternOrder.length - 1, idealEndIndex);

		return { startIndex, endIndex };
	}

	const scrollIndicators = $derived.by(() => {
		if (horizontal) {
			return {
				hasMoreAbove: stripScroll > 0,
				hasMoreBelow: stripScroll < clampStripScroll(Infinity, strip)
			};
		}
		const { startIndex, endIndex } = getVisibleRange();
		return {
			hasMoreAbove: startIndex > 0,
			hasMoreBelow: endIndex < patternOrder.length - 1
		};
	});

	function draw(): void {
		if (!ctx || !renderer) return;

		const hasSongs = projectStore.songs.length > 0;

		renderer.drawBackground(canvasHeight);

		const { startIndex, endIndex } = getVisibleRange();

		for (let i = startIndex; i <= endIndex; i++) {
			if (i < 0 || i >= patternOrder.length) continue;

			const patternId = patternOrder[i];
			const pattern = patternsRecord[patternId];

			const center = trackStart + i * cellLength;

			if (center < -cellLength || center > trackLength + cellLength) continue;

			const isSelected = i === currentPatternOrderIndex;
			// After a touch, the browser leaves its last position hovered.
			const isHovered = !horizontal && hoveredIndex === i;
			const isEditing = editingPatternIndex === i;
			const isDraggingThis = isDragging && draggedIndex === i;

			renderer.drawPatternCell({
				pattern,
				patternId,
				center,
				isSelected,
				isHovered,
				isEditing,
				editingValue: editingPatternValue,
				index: i,
				isDragging: isDraggingThis,
				orderIndexColor: patternOrderColors[i],
				isLoopMarker: i === loopPointId,
				isMissingPattern: hasSongs && pattern === undefined,
				isDimmed: isLane && !isActive,
				isFocused: isActive
			});
		}

		if (isDragging && dropTargetIndex !== null && draggedIndex !== dropTargetIndex) {
			const target = trackStart + dropTargetIndex * cellLength;
			const isLater = dropTargetIndex > (draggedIndex ?? -1);
			renderer.drawDropIndicator(target + (isLater ? cellLength : -cellLength) / 2);
		}
	}

	let editingPatternIndex: number | null = $state(null);
	let editingPatternValue: string = $state('');
	let isDragging: boolean = $state(false);
	let draggedIndex: number | null = $state(null);
	let dropTargetIndex: number | null = $state(null);
	let dragStart: number | null = null;
	let justFinishedDrag: boolean = $state(false);
	const DRAG_THRESHOLD = 5;

	/** Where the pointer is along the list, and how far across it. */
	function locate(position: PointerPosition): { along: number; across: number } {
		const rect = canvas.getBoundingClientRect();
		const x = position.clientX - rect.left;
		const y = position.clientY - rect.top;
		return horizontal ? { along: x, across: y } : { along: y, across: x };
	}

	function indexAt(along: number): number {
		return Math.round((along - trackStart) / cellLength);
	}

	function handleClick(event: MouseEvent): void {
		if (justFinishedDrag) {
			justFinishedDrag = false;
			return;
		}

		const { along, across } = locate(event);
		const clickedIndex = indexAt(along);

		if (clickedIndex >= 0 && clickedIndex < patternOrder.length) {
			if (playbackStore.isPlaying && clickedIndex === currentPatternOrderIndex) {
				return;
			}

			if (across <= laneWidth && across >= padding) {
				finishPatternEdit();
				switchPattern(clickedIndex);
				editingPatternIndex = clickedIndex;
				editingPatternValue = '';
				draw();
			} else {
				finishPatternEdit();
				switchPattern(clickedIndex);
			}
		} else {
			finishPatternEdit();
		}
	}

	function handleMouseDown(event: PointerPosition): void {
		if (isDragging) return;

		onActivate?.();
		justFinishedDrag = false;

		const { along, across } = locate(event);

		if (across < padding || across > laneWidth) return;

		const clickedIndex = indexAt(along);

		if (clickedIndex >= 0 && clickedIndex < patternOrder.length) {
			if (editingPatternIndex !== null && editingPatternIndex !== clickedIndex) {
				finishPatternEdit();
			}
			dragStart = along;
			draggedIndex = clickedIndex;
		}
	}

	function movePosition(fromIndex: number, toIndex: number): void {
		const before = {
			patternOrder: [...order.patternOrder],
			loopPointId: order.loopPointId,
			patternOrderColors: { ...order.patternOrderColors }
		};
		const result = PatternService.movePatternInOrder(
			patternOrder,
			fromIndex,
			toIndex
		);
		order.patternOrder = result.newPatternOrder;
		moveColor(fromIndex, toIndex);
		adjustLoopPointAfterMove(fromIndex, toIndex);
		recordPatternOrderHistory('patternOrder.move', 'Move pattern order slot', before);

		if (currentPatternOrderIndex === fromIndex) {
			currentPatternOrderIndex = toIndex;
			onPatternSelect?.(toIndex);
		} else if (
			fromIndex < currentPatternOrderIndex &&
			toIndex >= currentPatternOrderIndex
		) {
			currentPatternOrderIndex--;
			onPatternSelect?.(currentPatternOrderIndex);
		} else if (
			fromIndex > currentPatternOrderIndex &&
			toIndex <= currentPatternOrderIndex
		) {
			currentPatternOrderIndex++;
			onPatternSelect?.(currentPatternOrderIndex);
		}

		afterPatternOperation();
	}

	function handleMouseUp(): void {
		const wasDragging = isDragging;

		if (
			isDragging &&
			draggedIndex !== null &&
			dropTargetIndex !== null &&
			draggedIndex !== dropTargetIndex
		) {
			movePosition(draggedIndex, dropTargetIndex);
		}

		if (wasDragging) {
			justFinishedDrag = true;
		}

		isDragging = false;
		draggedIndex = null;
		dropTargetIndex = null;
		dragStart = null;

		draw();

		if (lastPointer !== null) {
			updateCursor(lastPointer);
		}
	}

	function handleWheel(event: WheelEvent): void {
		event.preventDefault();
		onActivate?.();
		const newIndex = currentPatternOrderIndex + Math.sign(event.deltaY);

		if (newIndex >= 0 && newIndex < patternOrder.length) {
			switchPattern(newIndex, false);
		}
	}

	const touchGestures = gridTouchGestures({
		get axis() {
			return horizontal ? 'x' : 'y';
		},
		// A strip scrolls freely, so it counts pixels instead of positions.
		rowHeight: () => (horizontal ? 1 : cellLength),
		onScroll: scrollByTouch,
		onSelectStart: startTouchDrag,
		onSelectMove: handleMouseMove,
		onSelectEnd: handleMouseUp
	});

	function scrollByTouch(positions: number): void {
		if (horizontal) {
			stripScroll = clampStripScroll(stripScroll + positions, strip);
			return;
		}
		onActivate?.();
		const target = Math.min(
			Math.max(currentPatternOrderIndex + positions, 0),
			patternOrder.length - 1
		);
		if (target !== currentPatternOrderIndex) switchPattern(target, false);
	}

	function startTouchDrag(position: PointerPosition): boolean {
		handleMouseDown(position);
		if (draggedIndex === null) return false;
		finishPatternEdit();
		isDragging = true;
		draw();
		return true;
	}

	function startPatternEdit(index: number): void {
		editingPatternIndex = index;
		editingPatternValue = '';
		draw();
	}

	function movePatternSelection(delta: number): void {
		const newIndex = currentPatternOrderIndex + delta;
		if (newIndex < 0 || newIndex >= patternOrder.length) return;

		if (editingPatternIndex !== null) {
			finishPatternEdit();
		}

		switchPattern(newIndex, false);
		startPatternEdit(newIndex);
	}

	function handleKeyDown(event: KeyboardEvent): void {
		const { key } = event;
		const [previousKey, nextKey] = horizontal
			? ['ArrowLeft', 'ArrowRight']
			: ['ArrowUp', 'ArrowDown'];
		if (key === previousKey || key === nextKey || (key >= '0' && key <= '9')) onActivate?.();

		if (key === previousKey) {
			event.preventDefault();
			movePatternSelection(-1);
			return;
		}

		if (key === nextKey) {
			event.preventDefault();
			movePatternSelection(1);
			return;
		}

		if (editingPatternIndex !== null) {
			if (key === 'Enter') {
				finishPatternEdit();
			} else if (key === 'Escape') {
				editingPatternIndex = null;
				editingPatternValue = '';
				draw();
			} else if (key >= '0' && key <= '9') {
				enterDigit(key);
			} else if (key === 'Backspace') {
				editingPatternValue = editingPatternValue.slice(0, -1);
				draw();
			}
			return;
		}

		if (key >= '0' && key <= '9') enterDigit(key);
	}

	/** Types a digit of the pattern number at the current position. */
	export function enterDigit(digit: string): void {
		if (editingPatternIndex === null) startPatternEdit(currentPatternOrderIndex);
		if (editingPatternValue.length >= 2) return;
		editingPatternValue += digit;
		applyPatternEditValue(editingPatternValue);
		if (editingPatternValue.length === 2) {
			editingPatternIndex = null;
			editingPatternValue = '';
		}
		draw();
	}

	function applyPatternEditValue(value: string): void {
		if (editingPatternIndex === null || value === '') return;

		const displayedValue = value.padStart(2, '0');
		const newId = parseInt(displayedValue);

		const result = PatternService.setPatternIdInOrderMultiChip(
			lanePatterns,
			patternOrder,
			editingPatternIndex,
			newId,
			(songIndex) => laneSongs[songIndex]?.getSchema(),
			(songIndex) => laneSongs[songIndex]?.getEffectiveChannelLabels(),
			projectStore.getDefaultPatternLength()
		);

		if (result) {
			const before = {
				patterns: projectStore.patterns.map((songPatterns) => [...songPatterns]),
				patternOrder: [...order.patternOrder]
			};
			result.newPatternsPerSong.forEach((newPatterns, songIndex) => {
				updateLanePatterns(songIndex, newPatterns);
			});
			order.patternOrder = result.newPatternOrder;
			recordPatternOrderHistory(
				'patternOrder.setPatternId',
				`Set pattern order slot to ${newId}`,
				before
			);
			onPatternOrderEdited?.();
		}
	}

	function finishPatternEdit(): void {
		if (editingPatternIndex === null) return;

		applyPatternEditValue(editingPatternValue);

		editingPatternIndex = null;
		editingPatternValue = '';
		draw();
	}

	let lastPointer: { along: number; across: number } | null = null;
	let hoveredIndex: number | null = null;
	let hoveredButton: 'remove' | 'up' | 'add' | 'clone' | null = $state(null);
	let contextMenuPosition: { x: number; y: number } | null = $state(null);
	let contextMenuPatternIndex: number | null = $state(null);

	function updateCursor({ along, across }: { along: number; across: number }): void {
		if (!canvas) return;

		const { startIndex, endIndex } = getVisibleRange();

		let newHoveredIndex: number | null = null;

		if (across <= laneWidth) {
			const calculatedIndex = indexAt(along);

			const isOverPattern =
				calculatedIndex >= 0 &&
				calculatedIndex < patternOrder.length &&
				calculatedIndex >= startIndex &&
				calculatedIndex <= endIndex;

			if (isOverPattern) {
				newHoveredIndex = calculatedIndex;
			}
		}

		if (hoveredIndex !== newHoveredIndex) {
			hoveredIndex = newHoveredIndex;
			draw();
		}

		if (!isDragging) {
			canvas.style.cursor = newHoveredIndex !== null ? 'grab' : 'default';
		}
	}

	function switchPattern(index: number, immediate = true): void {
		currentPatternOrderIndex = index;
		selectedRow = 0;
		onPatternSelect?.(index, immediate);

		if (lastPointer !== null) {
			updateCursor(lastPointer);
		}
	}

	function afterPatternOperation(): void {
		lastDrawnOrderIndex = -1;
		lastPatternOrderLength = -1;
		draw();

		if (lastPointer !== null) {
			updateCursor(lastPointer);
		}
	}

	function handleMouseMove(event: PointerPosition): void {
		const pointer = locate(event);
		lastPointer = pointer;

		if (draggedIndex !== null && !isDragging && dragStart !== null) {
			if (Math.abs(pointer.along - dragStart) > DRAG_THRESHOLD) {
				if (editingPatternIndex !== null) {
					editingPatternIndex = null;
					editingPatternValue = '';
				}
				isDragging = true;
				canvas.style.cursor = 'grabbing';
				draw();
			}
		}

		if (isDragging && draggedIndex !== null) {
			const newDropTargetIndex = indexAt(pointer.along);

			if (newDropTargetIndex >= 0 && newDropTargetIndex < patternOrder.length) {
				if (dropTargetIndex !== newDropTargetIndex) {
					dropTargetIndex = newDropTargetIndex;
					draw();
				}
			}
			canvas.style.cursor = 'grabbing';
		} else {
			updateCursor(pointer);
		}
	}

	function handleMouseLeave(): void {
		const previousHoveredIndex = hoveredIndex;
		hoveredIndex = null;
		hoveredButton = null;
		lastPointer = null;

		if (!isDragging) {
			canvas.style.cursor = 'default';
			draggedIndex = null;
			dragStart = null;
		}

		if (previousHoveredIndex !== null) {
			draw();
		}
	}

	function handleMouseEnter(): void {
		if (canvas) {
			canvas.focus();
		}
	}

	function addPatternAtIndex(index: number): void {
		if (!canAllocatePatternId) return;

		const before = {
			patterns: projectStore.patterns.map((songPatterns) => [...songPatterns]),
			patternOrder: [...order.patternOrder],
			loopPointId: order.loopPointId,
			patternOrderColors: { ...order.patternOrderColors }
		};
		const result = PatternService.addPatternAfterMultiChip(
			lanePatterns,
			patternOrder,
			index,
			(songIndex) => laneSongs[songIndex]?.getSchema(),
			(songIndex) => laneSongs[songIndex]?.getEffectiveChannelLabels(),
			projectStore.getDefaultPatternLength()
		);
		if (!result) return;

		result.newPatternsPerSong.forEach((newPatterns, songIndex) => {
			updateLanePatterns(songIndex, newPatterns);
		});
		order.patternOrder = result.newPatternOrder;
		shiftColorsAfterAdd(result.insertIndex);
		adjustLoopPointAfterAdd(result.insertIndex);
		const entry = recordPatternOrderHistory('patternOrder.add', `Add pattern ${result.newPatternId}`, before);
		if (projectStore.pt3Mode && !entry) return;
		currentPatternOrderIndex = result.insertIndex;
		selectedRow = 0;
		onPatternSelect?.(result.insertIndex);

		afterPatternOperation();
	}

	function removePatternAtIndex(index: number): void {
		const before = {
			patternOrder: [...order.patternOrder],
			loopPointId: order.loopPointId,
			patternOrderColors: { ...order.patternOrderColors }
		};
		const result = PatternService.removePatternAt(patternOrder, index);

		order.patternOrder = result.newPatternOrder;
		shiftColorsAfterRemove(index);
		adjustLoopPointAfterRemove(index, result.newPatternOrder.length);
		recordPatternOrderHistory('patternOrder.remove', `Remove pattern ${patternOrder[index]}`, before);

		currentPatternOrderIndex = PatternService.calculateAdjustedIndex(
			currentPatternOrderIndex,
			index,
			result.newPatternOrder.length
		);
		selectedRow = 0;
		onPatternSelect?.(currentPatternOrderIndex);

		afterPatternOperation();
	}

	function clonePatternAtIndex(index: number): void {
		if (!canAllocatePatternId) return;

		const before = {
			patterns: projectStore.patterns.map((songPatterns) => [...songPatterns]),
			patternOrder: [...order.patternOrder],
			loopPointId: order.loopPointId,
			patternOrderColors: { ...order.patternOrderColors }
		};
		const result = PatternService.clonePatternAfterMultiChip(
			lanePatterns,
			patternOrder,
			index,
			(songIndex) => laneSongs[songIndex]?.getSchema()
		);
		if (!result) return;

		result.newPatternsPerSong.forEach((newPatterns, songIndex) => {
			updateLanePatterns(songIndex, newPatterns);
		});
		order.patternOrder = result.newPatternOrder;
		shiftColorsAfterAdd(result.insertIndex);
		adjustLoopPointAfterAdd(result.insertIndex);
		const entry = recordPatternOrderHistory('patternOrder.clone', `Clone pattern ${patternOrder[index]}`, before);
		if (projectStore.pt3Mode && !entry) return;
		currentPatternOrderIndex = result.insertIndex;
		selectedRow = 0;
		onPatternSelect?.(result.insertIndex);

		afterPatternOperation();
	}

	function makePatternUniqueAtIndex(index: number): void {
		if (!canAllocatePatternId) return;

		if (!independent && projectStore.patterns.length > 1 && onMakeUnique) {
			onMakeUnique(index);
			return;
		}

		const targetPatternId = patternOrder[index];
		const before = {
			patterns: projectStore.patterns.map((songPatterns) => [...songPatterns]),
			patternOrder: [...order.patternOrder]
		};

		const result = PatternService.makePatternUniqueMultiChip(
			lanePatterns,
			patternOrder,
			index,
			(songIndex) => laneSongs[songIndex]?.getSchema()
		);
		if (!result) return;

		result.updatedPatterns.forEach((newPatterns, songIndex) => {
			updateLanePatterns(songIndex, newPatterns);
		});
		order.patternOrder = result.newPatternOrder;
		const entry = recordPatternOrderHistory(
			'patternOrder.makeUnique',
			`Make pattern ${targetPatternId} unique`,
			before
		);
		if (projectStore.pt3Mode && !entry) return;

		if (index === currentPatternOrderIndex) {
			selectedRow = 0;
		}

		afterPatternOperation();
	}

	const buttonStartX = $derived(laneWidth + lanesAfter * cellWidth + BUTTON_SPACING);
	const buttonCenterY = $derived(canvasHeight / 2);
	const totalHeight = BUTTON_SIZE * 4 + BUTTON_SPACING * 3;
	const startY = $derived(buttonCenterY - totalHeight / 2);
	const canRemove = $derived(patternOrder.length > 1);
	const canAllocatePatternId = $derived(
		PatternService.findNextAvailablePatternIdFromPatterns(lanePatterns, patternOrder) !==
			null
	);
	const noFreePatternTitle = 'No free pattern numbers (00-99 are used)';

	function handleContextMenu(event: MouseEvent): void {
		event.preventDefault();
		// A long press drags by touch, and Android also reports it as a right click.
		if (isDragging) return;
		const { along, across } = locate(event);
		const clickedIndex = indexAt(along);

		if (clickedIndex >= 0 && clickedIndex < patternOrder.length) {
			if (across >= padding && across <= laneWidth) {
				contextMenuPatternIndex = clickedIndex;
				contextMenuPosition = { x: event.clientX, y: event.clientY };
			}
		}
	}

	function closeContextMenu(): void {
		contextMenuPosition = null;
		contextMenuPatternIndex = null;
	}

	function handleContextMenuAction(data: { action: string }): void {
		if (contextMenuPatternIndex === null) {
			closeContextMenu();
			return;
		}

		const index = contextMenuPatternIndex;
		closeContextMenu();
		runPositionAction(data.action, index);
	}

	export function runPositionAction(action: string, index = currentPatternOrderIndex): void {
		// The action can move the positions, so the next digit must not go to the old one.
		finishPatternEdit();
		if (action === 'loop-set') {
			const before = { loopPointId: order.loopPointId };
			order.loopPointId = index;
			recordPatternOrderHistory('patternOrder.loopPoint', `Set loop marker to ${index}`, before);
			draw();
			return;
		}

		if (action === 'loop-clear') {
			const before = { loopPointId: order.loopPointId };
			order.loopPointId = 0;
			recordPatternOrderHistory('patternOrder.loopPoint', 'Clear loop marker', before);
			draw();
			return;
		}

		if (action === 'color-clear') {
			const before = { patternOrderColors: { ...order.patternOrderColors } };
			const next = { ...patternOrderColors };
			delete next[index];
			order.patternOrderColors = next;
			recordPatternOrderHistory('patternOrder.color', `Clear color for order ${index}`, before);
			draw();
			return;
		}

		if (action === 'color-picker') {
			open(ColorPickerModal, {
				initialColor: patternOrderColors[index] ?? '#808080'
			})
				.then((color: string | undefined) => {
					if (color !== undefined) {
						const before = { patternOrderColors: { ...order.patternOrderColors } };
						order.patternOrderColors = { ...patternOrderColors, [index]: color };
						recordPatternOrderHistory('patternOrder.color', `Set color for order ${index}`, before);
						draw();
					}
				})
				.catch(() => {});
			return;
		}

		switch (action) {
			case 'move-earlier':
				if (index > 0) movePosition(index, index - 1);
				break;
			case 'move-later':
				if (index < patternOrder.length - 1) movePosition(index, index + 1);
				break;
			case 'make-unique':
				makePatternUniqueAtIndex(index);
				break;
			case 'delete':
				if (canRemove) {
					removePatternAtIndex(index);
				}
				break;
			case 'add':
				addPatternAtIndex(index);
				break;
			case 'clone':
				clonePatternAtIndex(index);
				break;
		}
	}

	const contextMenuItems = $derived(positionActions(contextMenuPatternIndex));

	/** What can be done with a position of the order, the current one if none is given. */
	export function positionActions(
		index: number | null = currentPatternOrderIndex
	): MenuItem[] {
		const hideLoopMenuItem = index === 0 && loopPointId === 0;
		const loopMenuItem: MenuItem | null =
			hideLoopMenuItem
				? null
				: index !== null && index === loopPointId
					? { label: 'Clear loop marker', type: 'normal', action: 'loop-clear' }
					: { label: 'Set loop marker', type: 'normal', action: 'loop-set' };
		const base: MenuItem[] = [
			...(loopMenuItem ? [loopMenuItem] : []),
			{
				label: 'Make Unique',
				type: 'normal',
				action: 'make-unique',
				disabled: () => !canAllocatePatternId
			},
			{ label: 'Delete', type: 'normal', action: 'delete', disabled: () => !canRemove },
			{ label: 'Add', type: 'normal', action: 'add', disabled: () => !canAllocatePatternId },
			{ label: 'Clone', type: 'normal', action: 'clone', disabled: () => !canAllocatePatternId },
			{ label: 'Color...', type: 'normal', action: 'color-picker' }
		];
		const hasCustomColor =
			index !== null && patternOrderColors[index] !== undefined;
		return hasCustomColor
			? [...base, { label: 'Clear color', type: 'normal' as const, action: 'color-clear' }]
			: base;
	}
</script>

<div
	class={['relative', !horizontal && 'h-full']}
	style={horizontal ? `height: ${canvasHeight}px` : `width: ${canvasWidth}px`}>
	<div
		bind:this={containerDiv}
		class={[
			'relative h-full overflow-hidden',
			!isLane &&
				!horizontal &&
				'border border-pattern-empty transition-colors duration-150 focus-within:border-pattern-text focus-within:border-opacity-50'
		]}>
		<canvas
			bind:this={canvas}
			{@attach touchGestures}
			tabindex="0"
			onclick={handleClick}
			onwheel={handleWheel}
			onkeydown={handleKeyDown}
			onmousedown={handleMouseDown}
			onmouseup={handleMouseUp}
			onmousemove={handleMouseMove}
			onmouseleave={handleMouseLeave}
			onmouseenter={handleMouseEnter}
			oncontextmenu={handleContextMenu}
			class={[
				'bg-pattern-bg block focus:outline-none',
				horizontal ? 'touch-pan-y' : 'touch-pan-x'
			]}
			style="width: {canvasWidth}px; height: {canvasHeight}px;"></canvas>

		{#if horizontal}
			{#if scrollIndicators.hasMoreAbove}
				<div
					class="pointer-events-none absolute inset-y-0 left-0 w-4 bg-gradient-to-r from-[var(--color-order-bg)] to-transparent">
				</div>
			{/if}
			{#if scrollIndicators.hasMoreBelow}
				<div
					class="pointer-events-none absolute inset-y-0 right-0 w-4 bg-gradient-to-l from-[var(--color-order-bg)] to-transparent">
				</div>
			{/if}
		{:else if scrollIndicators.hasMoreAbove}
			<div
				class="pointer-events-none absolute inset-x-0 top-0 z-[1] flex justify-center"
				style="height: {FADE_HEIGHT}px; background: linear-gradient(to bottom, var(--color-order-bg), transparent);">
				{#if isActive}
					<span
						class="font-mono leading-none text-[var(--color-order-text)]"
						style="font-size: {fontSize}px; padding-top: 1px;">▲</span>
				{/if}
			</div>
		{/if}
		{#if !horizontal && scrollIndicators.hasMoreBelow}
			<div
				class="pointer-events-none absolute inset-x-0 bottom-0 z-[1] flex items-end justify-center"
				style="height: {FADE_HEIGHT}px; background: linear-gradient(to top, var(--color-order-bg), transparent);">
				{#if isActive}
					<span
						class="font-mono leading-none text-[var(--color-order-text)]"
						style="font-size: {fontSize}px; padding-bottom: 1px;">▼</span>
				{/if}
			</div>
		{/if}

	</div>
	{#if isActive && !horizontal}
		<div
			class="pointer-events-none absolute z-[2]"
			style="left: {buttonStartX}px; top: {startY}px; width: {BUTTON_SIZE}px;">
			<PatternOrderButton
				buttonType="up"
				isHovered={hoveredButton === 'up'}
				onClick={() => {
					if (canAllocatePatternId) makePatternUniqueAtIndex(currentPatternOrderIndex);
				}}
				onMouseEnter={() => (hoveredButton = canAllocatePatternId ? 'up' : null)}
				onMouseLeave={() => (hoveredButton = null)}
				disabled={!canAllocatePatternId}
				title={canAllocatePatternId ? 'Make Unique' : noFreePatternTitle}
				size={BUTTON_SIZE}>
				<IconCarbonUnlink
					class="text-pattern-text"
					style="height: {BUTTON_SIZE - 6}px; width: {BUTTON_SIZE - 6}px;" />
			</PatternOrderButton>
			<PatternOrderButton
				buttonType="remove"
				isHovered={hoveredButton === 'remove'}
				onClick={() => {
					if (canRemove) removePatternAtIndex(currentPatternOrderIndex);
				}}
				onMouseEnter={() => (hoveredButton = canRemove ? 'remove' : null)}
				onMouseLeave={() => (hoveredButton = null)}
				disabled={!canRemove}
				title="Remove"
				size={BUTTON_SIZE}>
				<IconCarbonSubtract
					class="text-pattern-text"
					style="height: {BUTTON_SIZE - 6}px; width: {BUTTON_SIZE - 6}px;" />
			</PatternOrderButton>
			<PatternOrderButton
				buttonType="add"
				isHovered={hoveredButton === 'add'}
				onClick={() => {
					if (canAllocatePatternId) addPatternAtIndex(currentPatternOrderIndex);
				}}
				onMouseEnter={() => (hoveredButton = canAllocatePatternId ? 'add' : null)}
				onMouseLeave={() => (hoveredButton = null)}
				disabled={!canAllocatePatternId}
				title={canAllocatePatternId ? 'Add' : noFreePatternTitle}
				size={BUTTON_SIZE}>
				<IconCarbonAdd
					class="text-pattern-text"
					style="height: {BUTTON_SIZE - 6}px; width: {BUTTON_SIZE - 6}px;" />
			</PatternOrderButton>
			<PatternOrderButton
				buttonType="clone"
				isHovered={hoveredButton === 'clone'}
				onClick={() => {
					if (canAllocatePatternId) clonePatternAtIndex(currentPatternOrderIndex);
				}}
				onMouseEnter={() => (hoveredButton = canAllocatePatternId ? 'clone' : null)}
				onMouseLeave={() => (hoveredButton = null)}
				disabled={!canAllocatePatternId}
				title={canAllocatePatternId ? 'Clone' : noFreePatternTitle}
				size={BUTTON_SIZE}
				hasMargin={false}>
				<IconCarbonCopy
					class="text-pattern-text"
					style="height: {BUTTON_SIZE - 6}px; width: {BUTTON_SIZE - 6}px;" />
			</PatternOrderButton>
		</div>
	{/if}

	<ContextMenu
		position={contextMenuPosition}
		items={contextMenuItems}
		onAction={handleContextMenuAction}
		onClose={closeContextMenu} />
</div>
