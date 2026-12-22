<script lang="ts">
	import type { Pattern } from '../../models/song';
	import { getPatternOrderColors } from '../../utils/pattern-order-colors';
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
	import { PATTERN_EDITOR_CONSTANTS } from './types';

	interface Props {
		songIndex?: number;
		laneCount?: number;
		isActive?: boolean;
		currentPatternOrderIndex: number;
		selectedRow: number;
		lineHeight?: number;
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

	const FONT_SIZE = 14;
	const isLane = $derived(laneCount > 1);
	const CELL_WIDTH = 32;
	const CELL_HEIGHT = 28;
	const PADDING = 12;
	const padding = $derived(isLane && songIndex > 0 ? 0 : PADDING);
	const FADE_HEIGHT = 30;
	const BUTTON_SIZE = 22;
	const BUTTON_SPACING = 2;
	const BUTTON_COLUMN_WIDTH = BUTTON_SIZE;

	let containerDiv: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let ctx: CanvasRenderingContext2D;
	const laneWidth = $derived(padding + CELL_WIDTH);
	const lanesAfter = $derived(isLane ? laneCount - 1 - songIndex : 0);
	const canvasWidth = $derived(
		lanesAfter > 0
			? laneWidth
			: laneWidth + BUTTON_SPACING + BUTTON_COLUMN_WIDTH + PADDING
	);
	let canvasHeight = $state(PATTERN_EDITOR_CONSTANTS.DEFAULT_CANVAS_HEIGHT);

	let COLORS = $state(getPatternOrderColors());
	let FONTS = $derived.by(() => {
		const family = settingsStore.uiFontFamily;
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
	let lastCanvasHeight = -1;
	let needsSetup = true;

	$effect(() => {
		if (!canvas) return;

		const orderIndex = currentPatternOrderIndex;
		const orderLength = patternOrder.length;
		const loopId = loopPointId;
		const height = canvasHeight;
		const hover = hoveredIndex;
		projectStore.songs.length;
		patternsRecord;
		patternOrderColors;

		if (needsSetup || !ctx) {
			ctx = canvas.getContext('2d')!;
			setupCanvas();
			needsSetup = false;
			lastDrawnOrderIndex = orderIndex;
			lastPatternOrderLength = orderLength;
			lastLoopPointId = loopId;
			lastCanvasHeight = height;
			lastHoveredIndex = hover;
			draw();
			return;
		}

		const sizeChanged = height !== lastCanvasHeight;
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
		lastCanvasHeight = height;
		lastHoveredIndex = hover;
		draw();

		if (orderChanged && lastMouseY !== null && lastMouseX !== null && !isDragging) {
			updateCursor(lastMouseY, lastMouseX);
		}
	});

	$effect(() => {
		if (isActive) return;
		editingPatternIndex = null;
		editingPatternValue = '';
	});

	function setupCanvas(): void {
		setupCanvasUtil({
			canvas,
			ctx,
			width: canvasWidth,
			height: canvasHeight,
			fontSize: FONT_SIZE,
			fonts: FONTS,
			textAlign: 'center',
			textBaseline: 'middle'
		});

		renderer = new PatternOrderRenderer({
			ctx,
			colors: COLORS,
			fonts: FONTS,
			canvasWidth,
			canvasHeight,
			fontSize: FONT_SIZE,
			cellWidth: CELL_WIDTH,
			cellHeight: CELL_HEIGHT,
			padding
		});
	}

	function updateSize(): void {
		if (!containerDiv || containerDiv.clientHeight <= 0) return;

		canvasHeight = Math.max(
			PATTERN_EDITOR_CONSTANTS.MIN_CANVAS_HEIGHT,
			containerDiv.clientHeight
		);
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
		const family = settingsStore.uiFontFamily;
		FONTS;
		if (!ctx || !canvas) return;

		setupCanvas();
		draw();

		if (!family || family === 'monospace' || family === 'sans-serif') return;

		const fontSpec = `${FONT_SIZE}px "${family}"`;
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
		const visibleCount = Math.floor(canvasHeight / CELL_HEIGHT);
		const halfVisible = Math.floor(visibleCount / 2);
		const startIndex = Math.max(0, currentPatternOrderIndex - halfVisible);

		const idealEndIndex = currentPatternOrderIndex + halfVisible;
		const endIndex = Math.min(patternOrder.length - 1, idealEndIndex);

		return { startIndex, endIndex };
	}

	const scrollIndicators = $derived.by(() => {
		const { startIndex, endIndex } = getVisibleRange();
		return {
			hasMoreAbove: startIndex > 0,
			hasMoreBelow: endIndex < patternOrder.length - 1
		};
	});

	function draw(): void {
		if (!ctx || !renderer) return;

		const centerY = canvasHeight / 2;
		const hasSongs = projectStore.songs.length > 0;

		renderer.drawBackground(canvasHeight);

		const { startIndex, endIndex } = getVisibleRange();

		for (let i = startIndex; i <= endIndex; i++) {
			if (i < 0 || i >= patternOrder.length) continue;

			const patternId = patternOrder[i];
			const pattern = patternsRecord[patternId];

			const y = centerY - (currentPatternOrderIndex - i) * CELL_HEIGHT;

			if (y < -CELL_HEIGHT || y > canvasHeight + CELL_HEIGHT) continue;

			const isSelected = i === currentPatternOrderIndex;
			const isHovered = hoveredIndex === i;
			const isEditing = editingPatternIndex === i;
			const isDraggingThis = isDragging && draggedIndex === i;

			renderer.drawPatternCell({
				pattern,
				patternId,
				y,
				isSelected,
				isHovered,
				isEditing,
				editingValue: editingPatternValue,
				index: i,
				isDragging: isDraggingThis,
				orderIndexColor: patternOrderColors[i],
				isLoopMarker: i === loopPointId,
				isMissingPattern: hasSongs && pattern === undefined,
				isDimmed: isLane && !isActive
			});
		}

		if (isDragging && dropTargetIndex !== null && draggedIndex !== dropTargetIndex) {
			const dropY = centerY - (currentPatternOrderIndex - dropTargetIndex) * CELL_HEIGHT;
			const indicatorY =
				dropTargetIndex > (draggedIndex ?? -1)
					? dropY + CELL_HEIGHT / 2
					: dropY - CELL_HEIGHT / 2;
			renderer.drawDropIndicator(indicatorY);
		}
	}

	let editingPatternIndex: number | null = $state(null);
	let editingPatternValue: string = $state('');
	let isDragging: boolean = $state(false);
	let draggedIndex: number | null = $state(null);
	let dropTargetIndex: number | null = $state(null);
	let dragStartY: number | null = null;
	let justFinishedDrag: boolean = $state(false);
	const DRAG_THRESHOLD = 5;

	function handleClick(event: MouseEvent): void {
		if (justFinishedDrag) {
			justFinishedDrag = false;
			return;
		}

		const rect = canvas.getBoundingClientRect();
		const x = event.clientX - rect.left;
		const y = event.clientY - rect.top;
		const centerY = canvasHeight / 2;

		const clickedIndex = Math.round(currentPatternOrderIndex + (y - centerY) / CELL_HEIGHT);

		if (clickedIndex >= 0 && clickedIndex < patternOrder.length) {
			if (playbackStore.isPlaying && clickedIndex === currentPatternOrderIndex) {
				return;
			}

			if (x <= laneWidth && x >= padding) {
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

	function handleMouseDown(event: MouseEvent): void {
		if (isDragging) return;

		onActivate?.();
		justFinishedDrag = false;

		const rect = canvas.getBoundingClientRect();
		const x = event.clientX - rect.left;
		const y = event.clientY - rect.top;
		const centerY = canvasHeight / 2;

		if (x < padding || x > laneWidth) return;

		const clickedIndex = Math.round(currentPatternOrderIndex + (y - centerY) / CELL_HEIGHT);

		if (clickedIndex >= 0 && clickedIndex < patternOrder.length) {
			if (editingPatternIndex !== null && editingPatternIndex !== clickedIndex) {
				finishPatternEdit();
			}
			dragStartY = y;
			draggedIndex = clickedIndex;
		}
	}

	function handleMouseUp(event: MouseEvent): void {
		const wasDragging = isDragging;

		if (
			isDragging &&
			draggedIndex !== null &&
			dropTargetIndex !== null &&
			draggedIndex !== dropTargetIndex
		) {
			const before = {
				patternOrder: [...order.patternOrder],
				loopPointId: order.loopPointId,
				patternOrderColors: { ...order.patternOrderColors }
			};
			const result = PatternService.movePatternInOrder(
				patternOrder,
				draggedIndex,
				dropTargetIndex
			);
			order.patternOrder = result.newPatternOrder;
			moveColor(draggedIndex, dropTargetIndex);
			adjustLoopPointAfterMove(draggedIndex, dropTargetIndex);
			recordPatternOrderHistory('patternOrder.move', 'Move pattern order slot', before);

			if (currentPatternOrderIndex === draggedIndex) {
				currentPatternOrderIndex = dropTargetIndex;
				onPatternSelect?.(dropTargetIndex);
			} else if (
				draggedIndex < currentPatternOrderIndex &&
				dropTargetIndex >= currentPatternOrderIndex
			) {
				currentPatternOrderIndex--;
				onPatternSelect?.(currentPatternOrderIndex);
			} else if (
				draggedIndex > currentPatternOrderIndex &&
				dropTargetIndex <= currentPatternOrderIndex
			) {
				currentPatternOrderIndex++;
				onPatternSelect?.(currentPatternOrderIndex);
			}

			afterPatternOperation();
		}

		if (wasDragging) {
			justFinishedDrag = true;
		}

		isDragging = false;
		draggedIndex = null;
		dropTargetIndex = null;
		dragStartY = null;

		draw();

		if (lastMouseY !== null && lastMouseX !== null) {
			updateCursor(lastMouseY, lastMouseX);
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
		if (key === 'ArrowUp' || key === 'ArrowDown' || (key >= '0' && key <= '9')) onActivate?.();

		if (key === 'ArrowUp') {
			event.preventDefault();
			movePatternSelection(-1);
			return;
		}

		if (key === 'ArrowDown') {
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
				if (editingPatternValue.length < 2) {
					editingPatternValue += key;
					applyPatternEditValue(editingPatternValue);
					if (editingPatternValue.length === 2) {
						editingPatternIndex = null;
						editingPatternValue = '';
					}
					draw();
				}
			} else if (key === 'Backspace') {
				editingPatternValue = editingPatternValue.slice(0, -1);
				draw();
			}
			return;
		}

		if (key >= '0' && key <= '9') {
			startPatternEdit(currentPatternOrderIndex);
			editingPatternValue += key;
			applyPatternEditValue(editingPatternValue);
			draw();
		}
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

	let lastMouseY: number | null = null;
	let lastMouseX: number | null = null;
	let hoveredIndex: number | null = null;
	let hoveredButton: 'remove' | 'up' | 'add' | 'clone' | null = $state(null);
	let contextMenuPosition: { x: number; y: number } | null = $state(null);
	let contextMenuPatternIndex: number | null = $state(null);

	function updateCursor(mouseY?: number, mouseX?: number): void {
		if (!canvas || mouseY === undefined) return;

		const centerY = canvasHeight / 2;
		const { startIndex, endIndex } = getVisibleRange();

		let newHoveredIndex: number | null = null;

		const buttonAreaLeft = laneWidth + BUTTON_SPACING;
		const buttonAreaRight = buttonAreaLeft + BUTTON_SIZE;
		const totalHeight = BUTTON_SIZE * 4 + BUTTON_SPACING * 3;
		const buttonAreaTop = centerY - totalHeight / 2;
		const buttonAreaBottom = buttonAreaTop + totalHeight;

		const isInButtonArea =
			mouseX !== undefined &&
			mouseX >= buttonAreaLeft &&
			mouseX <= buttonAreaRight &&
			mouseY >= buttonAreaTop &&
			mouseY <= buttonAreaBottom;

		if (!isInButtonArea && mouseX !== undefined && mouseX <= laneWidth) {
			const calculatedIndex = Math.round(
				currentPatternOrderIndex + (mouseY - centerY) / CELL_HEIGHT
			);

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

		if (lastMouseY !== null && lastMouseX !== null) {
			updateCursor(lastMouseY, lastMouseX);
		}
	}

	function afterPatternOperation(): void {
		lastDrawnOrderIndex = -1;
		lastPatternOrderLength = -1;
		draw();

		if (lastMouseY !== null && lastMouseX !== null) {
			updateCursor(lastMouseY, lastMouseX);
		}
	}

	function handleMouseMove(event: MouseEvent): void {
		const rect = canvas.getBoundingClientRect();
		const y = event.clientY - rect.top;
		const x = event.clientX - rect.left;
		lastMouseY = y;
		lastMouseX = x;

		if (draggedIndex !== null && !isDragging && dragStartY !== null) {
			if (Math.abs(y - dragStartY) > DRAG_THRESHOLD) {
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
			const centerY = canvasHeight / 2;
			const newDropTargetIndex = Math.round(
				currentPatternOrderIndex + (y - centerY) / CELL_HEIGHT
			);

			if (newDropTargetIndex >= 0 && newDropTargetIndex < patternOrder.length) {
				if (dropTargetIndex !== newDropTargetIndex) {
					dropTargetIndex = newDropTargetIndex;
					draw();
				}
			}
			canvas.style.cursor = 'grabbing';
		} else {
			updateCursor(y, x);
		}
	}

	function handleMouseLeave(): void {
		const previousHoveredIndex = hoveredIndex;
		hoveredIndex = null;
		hoveredButton = null;
		lastMouseY = null;
		lastMouseX = null;

		if (!isDragging) {
			canvas.style.cursor = 'default';
			draggedIndex = null;
			dragStartY = null;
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

	const buttonStartX = $derived(laneWidth + lanesAfter * CELL_WIDTH + BUTTON_SPACING);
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
		const rect = canvas.getBoundingClientRect();
		const x = event.clientX - rect.left;
		const y = event.clientY - rect.top;
		const centerY = canvasHeight / 2;

		const clickedIndex = Math.round(currentPatternOrderIndex + (y - centerY) / CELL_HEIGHT);

		if (clickedIndex >= 0 && clickedIndex < patternOrder.length) {
			if (x >= padding && x <= laneWidth) {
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

		if (data.action === 'loop-set') {
			const before = { loopPointId: order.loopPointId };
			order.loopPointId = index;
			recordPatternOrderHistory('patternOrder.loopPoint', `Set loop marker to ${index}`, before);
			draw();
			return;
		}

		if (data.action === 'loop-clear') {
			const before = { loopPointId: order.loopPointId };
			order.loopPointId = 0;
			recordPatternOrderHistory('patternOrder.loopPoint', 'Clear loop marker', before);
			draw();
			return;
		}

		if (data.action === 'color-clear') {
			const before = { patternOrderColors: { ...order.patternOrderColors } };
			const next = { ...patternOrderColors };
			delete next[index];
			order.patternOrderColors = next;
			recordPatternOrderHistory('patternOrder.color', `Clear color for order ${index}`, before);
			draw();
			return;
		}

		if (data.action === 'color-picker') {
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

		switch (data.action) {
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

	const contextMenuItems = $derived.by((): MenuItem[] => {
		const hideLoopMenuItem = contextMenuPatternIndex === 0 && loopPointId === 0;
		const loopMenuItem: MenuItem | null =
			hideLoopMenuItem
				? null
				: contextMenuPatternIndex !== null && contextMenuPatternIndex === loopPointId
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
			contextMenuPatternIndex !== null &&
			patternOrderColors[contextMenuPatternIndex] !== undefined;
		return hasCustomColor
			? [...base, { label: 'Clear color', type: 'normal' as const, action: 'color-clear' }]
			: base;
	});
</script>

<div class="relative h-full" style="width: {canvasWidth}px;">
	<div
		bind:this={containerDiv}
		class={[
			'relative h-full overflow-hidden',
			!isLane &&
				'border border-pattern-empty transition-colors duration-150 focus-within:border-pattern-text focus-within:border-opacity-50'
		]}>
		<canvas
			bind:this={canvas}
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
			class="bg-pattern-bg block focus:outline-none"
			style="width: {canvasWidth}px; height: {canvasHeight}px;"></canvas>

		{#if scrollIndicators.hasMoreAbove}
			<div
				class="pointer-events-none absolute inset-x-0 top-0 z-[1] flex justify-center"
				style="height: {FADE_HEIGHT}px; background: linear-gradient(to bottom, var(--color-order-bg), transparent);">
				{#if isActive}
					<span
						class="font-mono leading-none text-[var(--color-order-text)]"
						style="font-size: {FONT_SIZE}px; padding-top: 1px;">▲</span>
				{/if}
			</div>
		{/if}
		{#if scrollIndicators.hasMoreBelow}
			<div
				class="pointer-events-none absolute inset-x-0 bottom-0 z-[1] flex items-end justify-center"
				style="height: {FADE_HEIGHT}px; background: linear-gradient(to top, var(--color-order-bg), transparent);">
				{#if isActive}
					<span
						class="font-mono leading-none text-[var(--color-order-text)]"
						style="font-size: {FONT_SIZE}px; padding-bottom: 1px;">▼</span>
				{/if}
			</div>
		{/if}

	</div>
	{#if isActive}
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
