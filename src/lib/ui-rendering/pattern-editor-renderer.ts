import { segmentKey } from './pattern-grid-rows';
import type { PatternEditorTextParser, FieldSegment } from './pattern-editor-text-parser';
import type { Chip } from '../chips/types';
import { partLanes } from '../chips/composite/part-lanes';
import { BaseCanvasRenderer, type BaseRenderOptions } from './base-canvas-renderer';
import { PatternTemplateParser } from '../services/pattern/editing/pattern-template-parsing';
import type { getColors } from '../utils/colors';
import type { VirtualChannelGroup } from '../models/virtual-channels';
import {
	isEffectFieldKey,
	MAX_CHANNEL_EFFECT_COLUMNS,
	MIN_CHANNEL_EFFECT_COLUMNS,
	resolveSchemaField,
	allowsEffectColumnChanges
} from '../chips/base/channel-effect-columns';
import { emptyNoteBaselineYOffset, type EmptyNoteAlignment } from './empty-note-alignment';
import { isSoundingNoteName, parseNoteFromString } from '../utils/note-utils';
import type { ChannelHeaderRoute } from '../chips/base/header-route';
import { RowBitmapCache } from './row-bitmap-cache';
import { MonospaceTextRun } from './monospace-text-run';

export const CHANNEL_LEVEL_STRIP_HEIGHT = 6;

const SEPARATOR_MARGIN = 4;
const HEADER_ARROW_LENGTH = 7;
const HEADER_BUS_LANE_PITCH = 12;
const HEADER_ARROW_BAR_GAP = 8;
const ROW_BITMAP_CACHE_SIZE = 256;
const MONOSPACE_PROBE_CHARS = ['i', 'W', '.', '-', ' '];

function headerRouteSideLane(buttonWidth: number): number {
	const preferred = Math.round(buttonWidth * 0.34);
	const cap = Math.floor(buttonWidth * 0.32);
	return Math.max(28, Math.min(preferred, cap, 72));
}

export function channelLevelBarBox(
	buttonX: number,
	buttonWidth: number
): { x: number; width: number } {
	const lane = headerRouteSideLane(buttonWidth);
	const width = Math.max(10, buttonWidth - lane * 2);
	const used = Math.min(width, buttonWidth);
	return { x: buttonX + (buttonWidth - used) / 2, width: used };
}

export function headerRouteDockX(
	buttonX: number,
	buttonWidth: number,
	side: 'left' | 'right'
): number {
	const bar = channelLevelBarBox(buttonX, buttonWidth);
	const wing = HEADER_ARROW_LENGTH / 2;
	const x =
		side === 'left'
			? bar.x - HEADER_ARROW_BAR_GAP - wing
			: bar.x + bar.width + HEADER_ARROW_BAR_GAP + wing;
	return Math.round(x);
}

export function getChannelLevelStripDeviceRect(
	lineHeight: number,
	cssWidth: number,
	scale: number
): { x: number; y: number; width: number; height: number } {
	const safeScale = scale > 0 ? scale : 1;
	return {
		x: 0,
		y: Math.round(lineHeight * safeScale),
		width: Math.max(0, Math.round(cssWidth * safeScale)),
		height: Math.max(0, Math.round(CHANNEL_LEVEL_STRIP_HEIGHT * safeScale))
	};
}

const EFFECT_COLUMN_CONTROL_MIN_WIDTH = 10;
const EFFECT_COLUMN_CONTROL_MAX_WIDTH = 14;

export interface PatternEditorRenderOptions extends Omit<BaseRenderOptions, 'colors'> {
	colors: ReturnType<typeof getColors>;
	lineHeight: number;
	schema: Chip['schema'];
	channelSeparatorWidth: number;
	selectionStyle: 'inverted' | 'filled';
	emptyNoteAlignment: EmptyNoteAlignment;
}

export interface RowRenderData {
	rowString: string;
	y: number;
	isSelected: boolean;
	rowIndex: number;
	selectedColumn: number;
	segments: FieldSegment[];
	segmentKey?: string;
	cellPositions: ReturnType<PatternEditorTextParser['getCellPositions']>;
	channelMuted: boolean[];
	selectionStartCol?: number | null;
	selectionEndCol?: number | null;
}

interface RowLayoutPixels {
	channelPositions: number[];
	channelTextEnds: number[];
	globalColumns: Array<{ fieldKey: string; x: number; width: number }>;
	anchorSeparatorXs: number[];
}

export interface PartSpan {
	label: string;
	x: number;
	width: number;
}

export interface ChannelLabelData {
	rowString: string;
	channelLabels: string[];
	channelMuted: boolean[];
	virtualChannelGroups?: VirtualChannelGroup[];
	channelRoleMarks?: (string | null)[];
	channelLevels?: number[];
	effectColumnControlsEnabled?: boolean;
	headerRoutes?: ChannelHeaderRoute[];
}

export interface RoleDrive {
	sourceIndices: number[];
	voiceIndices: number[];
}

interface HeaderBus {
	fromIndices: number[];
	toIndices: number[];
	lane: number;
	arrow: boolean;
	color: string;
	label?: string;
}

export function roleDrives(
	groups: readonly { virtualChannelIndices: readonly number[] }[] = [],
	marks: readonly (string | null)[] = []
): RoleDrive[] {
	return groups
		.map(({ virtualChannelIndices }) => ({
			sourceIndices: virtualChannelIndices.filter((index) => marks[index]),
			voiceIndices: virtualChannelIndices.filter((index) => !marks[index])
		}))
		.filter(
			({ sourceIndices, voiceIndices }) => sourceIndices.length > 0 && voiceIndices.length > 0
		);
}

export type ChannelEffectColumnControlAction = 'add' | 'remove';

export interface ChannelEffectColumnControlHit {
	channelIndex: number;
	action: ChannelEffectColumnControlAction;
}

export class PatternEditorRenderer extends BaseCanvasRenderer {
	private lineHeight: number;
	private schema: Chip['schema'];
	private patternColors: ReturnType<typeof getColors>;
	private channelSeparatorWidth: number;
	private selectionStyle: 'inverted' | 'filled';
	private emptyNoteAlignment: EmptyNoteAlignment;
	private emptyNoteBaselineOffset: number | null = null;
	private layoutCacheKey = '';
	private layoutCache: RowLayoutPixels = {
		channelPositions: [],
		channelTextEnds: [],
		globalColumns: [],
		anchorSeparatorXs: []
	};
	private anchorSeparatorXs: number[] = [];
	private effectColumnCounts: number[] = [];
	private virtualChannelMap: Record<number, number> | undefined;
	private effectColumnControlsEnabled = true;
	private rowBitmaps = new RowBitmapCache(ROW_BITMAP_CACHE_SIZE);
	private glyphWidths = new Map<string, number>();
	private glyphFont = '';
	private isMonospace = false;

	constructor(options: PatternEditorRenderOptions) {
		super(options);
		this.lineHeight = options.lineHeight;
		this.schema = options.schema;
		this.patternColors = options.colors;
		this.channelSeparatorWidth = options.channelSeparatorWidth;
		this.selectionStyle = options.selectionStyle;
		this.emptyNoteAlignment = options.emptyNoteAlignment;
	}

	setChannelEffectColumnCounts(counts: number[]): void {
		this.effectColumnCounts = counts;
	}

	setVirtualChannelMap(map: Record<number, number> | undefined): void {
		this.virtualChannelMap = map;
	}

	drawRow(data: RowRenderData): void {
		this.drawCachedBand(this.rowBitmapKey(data), data.y, (y) => this.paintRow({ ...data, y }));
	}

	invalidateFontCaches(): void {
		this.rowBitmaps.clear();
		this.glyphWidths.clear();
		this.glyphFont = '';
		this.layoutCacheKey = '';
		this.emptyNoteBaselineOffset = null;
	}

	private paintRow(data: RowRenderData): void {
		this.drawRowBackground(data);
		this.drawRowText(data);
		this.drawInvertedSelectionOverlay(data);
	}

	private drawCachedBand(contentKey: string, y: number, paint: (y: number) => void): void {
		if (typeof document === 'undefined' || !this.ctx.getTransform) {
			paint(y);
			return;
		}
		const scale = this.ctx.getTransform().a;
		const deviceY = y * scale;
		const top = Math.floor(deviceY);
		const offset = (deviceY - top) / scale;
		const alpha = this.ctx.globalAlpha;
		const key = [
			this.ctx.font,
			scale,
			offset,
			alpha,
			this.effectColumnCounts.join(),
			this.virtualMapKey(),
			contentKey
		].join('\0');

		let bitmap = this.rowBitmaps.get(key);
		if (!bitmap) {
			const created = this.rowBitmaps.create(
				key,
				Math.ceil(this.canvasWidth * scale),
				Math.ceil((offset + this.lineHeight) * scale)
			);
			if (!created) {
				paint(y);
				return;
			}
			bitmap = created;
			this.paintBandBitmap(bitmap.ctx, offset, scale, alpha, paint);
		}

		this.save();
		this.ctx.setTransform(1, 0, 0, 1, 0, 0);
		this.ctx.globalAlpha = 1;
		this.ctx.drawImage(bitmap.canvas, 0, top);
		this.restore();
	}

	private paintBandBitmap(
		target: CanvasRenderingContext2D,
		y: number,
		scale: number,
		alpha: number,
		paint: (y: number) => void
	): void {
		const screen = this.ctx;
		target.setTransform(scale, 0, 0, scale, 0, 0);
		target.font = screen.font;
		target.textAlign = screen.textAlign;
		target.textBaseline = screen.textBaseline;
		this.ctx = target;
		try {
			this.fillRect(0, y, this.canvasWidth, this.lineHeight, this.patternColors.patternBg);
			target.globalAlpha = alpha;
			paint(y);
		} finally {
			this.ctx = screen;
		}
	}

	private rowBitmapKey(data: RowRenderData): string {
		return [
			'row',
			data.rowString,
			data.rowIndex % 4,
			data.isSelected ? data.selectedColumn : '',
			data.selectionStartCol ?? '',
			data.selectionEndCol ?? '',
			data.channelMuted.join(),
			data.segmentKey ?? segmentKey(data.segments)
		].join('\0');
	}

	private measureGlyph(char: string): number {
		let width = this.glyphWidths.get(char);
		if (width === undefined) {
			width = this.measureText(char);
			this.glyphWidths.set(char, width);
		}
		return width;
	}

	private prepareGlyphCache(): void {
		if (this.ctx.font === this.glyphFont) return;
		this.glyphFont = this.ctx.font;
		this.glyphWidths.clear();
		const widths = MONOSPACE_PROBE_CHARS.map((char) => this.measureGlyph(char));
		this.isMonospace = widths.every((width) => Math.abs(width - widths[0]) < 0.01);
	}

	drawChannelLabels(data: ChannelLabelData): void {
		this.effectColumnControlsEnabled = data.effectColumnControlsEnabled !== false;
		const layout = this.getRowLayout(data.rowString);
		const separatorMargin = 4;

		this.drawCachedBand(this.channelLabelsBitmapKey(data), 0, () =>
			this.paintChannelLabels(data, layout, separatorMargin)
		);
		this.drawChannelLevelStrip(data, layout.channelPositions, separatorMargin);
		this.drawHeaderBuses(
			this.collectHeaderBuses(data),
			layout.channelPositions,
			separatorMargin
		);
	}

	private channelLabelsBitmapKey(data: ChannelLabelData): string {
		return JSON.stringify([
			'header',
			data.rowString,
			data.channelLabels,
			data.channelMuted,
			data.virtualChannelGroups,
			data.channelRoleMarks,
			this.effectColumnControlsEnabled
		]);
	}

	private paintChannelLabels(
		data: ChannelLabelData,
		{ channelPositions, channelTextEnds, globalColumns }: RowLayoutPixels,
		separatorMargin: number
	): void {
		const centerY = this.lineHeight / 2;
		const borderWidth = 1;

		this.fillRect(0, 0, this.canvasWidth, this.lineHeight, this.patternColors.patternBg);

		this.save();
		this.setTextBaseline('middle');

		if (this.schema.globalColumnLabels) {
			const textColor = this.patternColors.patternRowNum || this.patternColors.patternText;
			for (const { fieldKey, x, width } of globalColumns) {
				const label = this.schema.globalColumnLabels[fieldKey];
				if (label) {
					const labelWidth = this.measureText(label);
					const textX = x + (width - labelWidth) / 2;
					this.fillText(
						label,
						textX,
						this.getVerticallyCenteredTextY(label, centerY),
						textColor
					);
				}
			}
		}

		const hasVirtualGroups =
			data.virtualChannelGroups &&
			data.virtualChannelGroups.some((g) => g.virtualChannelIndices.length > 1);

		if (hasVirtualGroups && data.virtualChannelGroups) {
			this.drawVirtualChannelGroupLabels(
				data,
				channelPositions,
				channelTextEnds,
				separatorMargin,
				borderWidth
			);
		} else {
			for (let i = 0; i < data.channelLabels.length && i < channelPositions.length; i++) {
				this.drawSingleChannelLabel(
					this.channelHeaderText(
						this.formatChannelHeaderLabel(data.channelLabels[i]),
						i,
						data
					),
					i,
					channelPositions,
					channelTextEnds[i],
					separatorMargin,
					borderWidth,
					data.channelMuted[i] ?? false
				);
			}
		}

		this.restore();
	}

	drawChannelLevelStripOnOverlay(
		overlayCtx: CanvasRenderingContext2D,
		data: ChannelLabelData
	): void {
		const channelPositions =
			data.channelLevels !== undefined ? this.calculateChannelPositions(data.rowString) : [];
		const saved = this.ctx;
		this.ctx = overlayCtx;
		overlayCtx.clearRect(0, 0, this.canvasWidth, CHANNEL_LEVEL_STRIP_HEIGHT);
		if (data.channelLevels !== undefined) {
			this.drawChannelLevelStrip(data, channelPositions, 4, 0);
		}
		this.ctx = saved;
	}

	private drawVirtualChannelGroupLabels(
		data: ChannelLabelData,
		channelPositions: number[],
		channelTextEnds: number[],
		separatorMargin: number,
		borderWidth: number
	): void {
		const groups = data.virtualChannelGroups!;

		for (const group of groups) {
			const indices = group.virtualChannelIndices;
			const isVirtualGroup = indices.length > 1;

			if (!isVirtualGroup) {
				const idx = indices[0];
				if (idx < channelPositions.length) {
					this.drawSingleChannelLabel(
						this.channelHeaderText(
							this.formatChannelHeaderLabel(group.hardwareLabel),
							idx,
							data
						),
						idx,
						channelPositions,
						channelTextEnds[idx],
						separatorMargin,
						borderWidth,
						data.channelMuted[idx] ?? false
					);
				}
				continue;
			}

			const firstIdx = indices[0];
			const lastIdx = indices[indices.length - 1];
			if (firstIdx >= channelPositions.length) continue;

			for (let vi = 0; vi < indices.length; vi++) {
				const vchIdx = indices[vi];
				if (vchIdx >= channelPositions.length) continue;
				const virtualLabel = group.virtualLabels[vi] ?? '';
				let suffix = virtualLabel.startsWith(group.hardwareLabel)
					? virtualLabel.slice(group.hardwareLabel.length)
					: virtualLabel;
				suffix = suffix.replace(/^[:\-\s]+/, '');
				const virtualText = suffix
					? `${group.hardwareLabel}:${suffix}`
					: group.hardwareLabel;
				this.drawSingleChannelLabel(
					this.channelHeaderText(virtualText, vchIdx, data),
					vchIdx,
					channelPositions,
					channelTextEnds[vchIdx],
					separatorMargin,
					borderWidth,
					data.channelMuted[vchIdx] ?? false
				);
			}

			const groupStart = channelPositions[firstIdx];
			const groupEnd = this.channelColumnEnd(lastIdx, channelPositions);
			const groupX = Math.max(0, groupStart - separatorMargin);
			const groupWidth =
				(groupEnd < this.canvasWidth ? groupEnd - separatorMargin : this.canvasWidth) -
				groupX;
			const groupBorderColor =
				this.patternColors.patternCellSelected ||
				this.patternColors.patternSelected ||
				this.patternColors.patternText;

			this.save();
			this.ctx.globalAlpha = 0.6;
			this.ctx.lineWidth = 2;
			this.ctx.strokeStyle = groupBorderColor;
			const buttonHeight = this.lineHeight - 4;
			const buttonY = (this.lineHeight - buttonHeight) / 2;
			this.ctx.strokeRect(groupX, buttonY, groupWidth, buttonHeight);
			this.restore();
		}
	}

	private channelHeaderText(label: string, index: number, data: ChannelLabelData): string {
		const mark = data.channelRoleMarks?.[index];
		return mark ? `${label} ${mark}` : label;
	}

	private formatChannelHeaderLabel(label: string): string {
		if (label.includes(' ') || label.length > 2) {
			return label;
		}
		return `Channel ${label}`;
	}

	private drawSingleChannelLabel(
		label: string,
		index: number,
		channelPositions: number[],
		textEnd: number,
		separatorMargin: number,
		borderWidth: number,
		isMuted: boolean
	): void {
		const channelStart = channelPositions[index];
		const channelEnd = this.channelColumnEnd(index, channelPositions);
		const buttonX = Math.max(0, channelStart - separatorMargin);
		const buttonEnd =
			channelEnd < this.canvasWidth ? channelEnd - separatorMargin : this.canvasWidth;
		const buttonWidth = buttonEnd - buttonX;
		const buttonHeight = this.lineHeight - 4;
		const buttonY = (this.lineHeight - buttonHeight) / 2;
		const centerY = buttonY + buttonHeight / 2;
		const labelWidth = this.measureText(label);
		const showEffectControls = allowsEffectColumnChanges(this.schema);
		const controlLayout = this.getEffectColumnControlLayout(buttonHeight);
		const controlsWidth = showEffectControls
			? controlLayout.width * 2 + controlLayout.gap + controlLayout.margin * 2
			: 0;
		const textAreaWidth = Math.max(0, buttonWidth - controlsWidth);
		const centeredX = (channelStart + textEnd - labelWidth) / 2;
		const textX = Math.max(buttonX, Math.min(centeredX, buttonX + textAreaWidth - labelWidth));
		const headerColor = this.patternColors.patternRowNum || this.patternColors.patternText;
		const textColor = isMuted ? this.patternColors.patternEmpty : headerColor;
		const borderColor = isMuted
			? this.patternColors.patternEmpty
			: this.patternColors.patternCellSelected ||
				this.patternColors.patternSelected ||
				this.patternColors.patternText;
		const bgColor = this.patternColors.patternSelected || this.patternColors.patternBg;

		this.fillRectWithAlpha(buttonX, buttonY, buttonWidth, buttonHeight, bgColor, 0.3);

		this.save();
		this.ctx.globalAlpha = 0.4;
		this.strokeRect(buttonX, buttonY, buttonWidth, buttonHeight, borderColor, borderWidth);
		this.restore();

		this.fillText(label, textX, this.getVerticallyCenteredTextY(label, centerY), textColor);
		if (showEffectControls) {
			this.drawEffectColumnControls(
				index,
				buttonX,
				buttonWidth,
				buttonY,
				buttonHeight,
				headerColor,
				centerY
			);
		}
	}

	private getVerticallyCenteredTextY(text: string, centerY: number): number {
		const metrics = this.ctx.measureText(text);
		const ascent = metrics.actualBoundingBoxAscent;
		const descent = metrics.actualBoundingBoxDescent;
		if (!Number.isFinite(ascent) || !Number.isFinite(descent)) {
			return centerY;
		}
		return centerY + (ascent - descent) / 2;
	}

	private getEffectColumnControlLayout(buttonHeight: number): {
		width: number;
		gap: number;
		margin: number;
		hitPadX: number;
	} {
		const compact = buttonHeight <= 12;
		const width = Math.max(
			EFFECT_COLUMN_CONTROL_MIN_WIDTH,
			Math.min(EFFECT_COLUMN_CONTROL_MAX_WIDTH, Math.round(buttonHeight * 0.7))
		);
		return {
			width,
			gap: compact ? 1 : 2,
			margin: compact ? 1 : 2,
			hitPadX: Math.max(4, Math.round(width * 0.5))
		};
	}

	private getEffectColumnControlRects(
		buttonX: number,
		buttonWidth: number,
		buttonY: number,
		buttonHeight: number
	): {
		remove: { x: number; y: number; width: number; height: number };
		add: { x: number; y: number; width: number; height: number };
	} {
		const { width, gap, margin } = this.getEffectColumnControlLayout(buttonHeight);
		const addX = buttonX + buttonWidth - margin - width;
		const removeX = addX - gap - width;
		return {
			remove: { x: removeX, y: 0, width, height: this.lineHeight },
			add: { x: addX, y: 0, width, height: this.lineHeight }
		};
	}

	private getEffectColumnControlHitRects(
		buttonX: number,
		buttonWidth: number,
		buttonY: number,
		buttonHeight: number
	): {
		remove: { x: number; y: number; width: number; height: number };
		add: { x: number; y: number; width: number; height: number };
	} {
		const layout = this.getEffectColumnControlLayout(buttonHeight);
		const visual = this.getEffectColumnControlRects(
			buttonX,
			buttonWidth,
			buttonY,
			buttonHeight
		);
		const splitX = visual.remove.x + visual.remove.width + layout.gap / 2;
		const removeLeft = visual.remove.x - layout.hitPadX;
		const addRight = visual.add.x + visual.add.width + layout.hitPadX;
		return {
			remove: {
				x: removeLeft,
				y: 0,
				width: splitX - removeLeft,
				height: this.lineHeight
			},
			add: {
				x: splitX,
				y: 0,
				width: addRight - splitX,
				height: this.lineHeight
			}
		};
	}

	private drawEffectColumnControls(
		channelIndex: number,
		buttonX: number,
		buttonWidth: number,
		buttonY: number,
		buttonHeight: number,
		textColor: string,
		centerY: number
	): void {
		const count = this.effectColumnCounts[channelIndex] ?? MIN_CHANNEL_EFFECT_COLUMNS;
		const rects = this.getEffectColumnControlRects(buttonX, buttonWidth, buttonY, buttonHeight);
		const canRemove = this.effectColumnControlsEnabled && count > MIN_CHANNEL_EFFECT_COLUMNS;
		const canAdd = this.effectColumnControlsEnabled && count < MAX_CHANNEL_EFFECT_COLUMNS;
		this.drawEffectColumnControl(rects.remove, 'remove', textColor, canRemove, centerY);
		this.drawEffectColumnControl(rects.add, 'add', textColor, canAdd, centerY);
	}

	private drawEffectColumnControl(
		rect: { x: number; y: number; width: number; height: number },
		action: ChannelEffectColumnControlAction,
		textColor: string,
		enabled: boolean,
		centerY: number
	): void {
		this.save();
		this.ctx.globalAlpha = enabled ? 0.85 : 0.28;
		this.ctx.lineCap = 'square';
		const cx = Math.floor(rect.x + rect.width / 2) + 0.5;
		const cy = centerY;
		const iconSpan = Math.min(rect.width, 12);
		const arm = Math.max(2, Math.round(iconSpan * 0.22));
		this.beginPath();
		this.moveTo(cx - arm, cy);
		this.lineTo(cx + arm, cy);
		if (action === 'add') {
			this.moveTo(cx, cy - arm);
			this.lineTo(cx, cy + arm);
		}
		this.stroke(textColor, 1);
		this.restore();
	}

	partSpans(rowString: string): PartSpan[] {
		const { parts } = this.schema;
		if (!parts) return [];
		const { channelPositions, globalColumns } = this.getRowLayout(rowString);
		const starts = partLanes(this.schema, this.virtualChannelMap).map(({ start }) => {
			const previousChannelX = channelPositions[start - 1] ?? 0;
			const columnXs = globalColumns.map(({ x }) => x).filter((x) => x > previousChannelX);
			return Math.min(channelPositions[start] ?? this.canvasWidth, ...columnXs);
		});
		return parts.map(({ role }, index) => ({
			label: role.toUpperCase(),
			x: starts[index]! - SEPARATOR_MARGIN,
			width: (starts[index + 1] ?? this.canvasWidth + SEPARATOR_MARGIN) - starts[index]!
		}));
	}

	hitTestEffectColumnControl(
		x: number,
		y: number,
		rowString: string
	): ChannelEffectColumnControlHit | null {
		if (!allowsEffectColumnChanges(this.schema)) return null;
		if (y < 0 || y > this.lineHeight) return null;
		const channelPositions = this.calculateChannelPositions(rowString);
		const separatorMargin = 4;
		const buttonHeight = this.lineHeight - 4;
		const buttonY = (this.lineHeight - buttonHeight) / 2;

		for (let index = 0; index < channelPositions.length; index++) {
			const channelStart = channelPositions[index];
			const channelEnd = this.channelColumnEnd(index, channelPositions);
			const buttonX = Math.max(0, channelStart - separatorMargin);
			const buttonEnd =
				channelEnd < this.canvasWidth ? channelEnd - separatorMargin : this.canvasWidth;
			const buttonWidth = buttonEnd - buttonX;
			const rects = this.getEffectColumnControlHitRects(
				buttonX,
				buttonWidth,
				buttonY,
				buttonHeight
			);
			const count = this.effectColumnCounts[index] ?? MIN_CHANNEL_EFFECT_COLUMNS;
			const controlsEnabled = this.effectColumnControlsEnabled;
			if (
				this.pointInControl(x, y, rects.remove) &&
				(!controlsEnabled || count > MIN_CHANNEL_EFFECT_COLUMNS)
			) {
				return { channelIndex: index, action: 'remove' };
			}
			if (
				this.pointInControl(x, y, rects.add) &&
				(!controlsEnabled || count < MAX_CHANNEL_EFFECT_COLUMNS)
			) {
				return { channelIndex: index, action: 'add' };
			}
		}
		return null;
	}

	private pointInControl(
		x: number,
		y: number,
		rect: { x: number; y: number; width: number; height: number }
	): boolean {
		return x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height;
	}

	private drawChannelLevelStrip(
		data: ChannelLabelData,
		channelPositions: number[],
		separatorMargin: number,
		stripTopY: number = this.lineHeight
	): void {
		const levels = data.channelLevels;
		if (!levels) return;

		const barHeight = Math.max(2, Math.round(CHANNEL_LEVEL_STRIP_HEIGHT * 0.5));
		const barY = stripTopY + Math.floor((CHANNEL_LEVEL_STRIP_HEIGHT - barHeight) / 2);

		for (let i = 0; i < channelPositions.length; i++) {
			const channelStart = channelPositions[i];
			const channelEnd = this.channelColumnEnd(i, channelPositions);
			const buttonX = Math.max(0, channelStart - separatorMargin);
			const buttonEnd =
				channelEnd < this.canvasWidth ? channelEnd - separatorMargin : this.canvasWidth;
			const buttonWidth = buttonEnd - buttonX;
			const isMuted = data.channelMuted[i] ?? false;
			const level = isMuted ? 0 : (levels[i] ?? 0);

			this.drawCenteredChannelLevelBar(buttonX, buttonWidth, barY, barHeight, level, isMuted);
		}
	}

	private drawCenteredChannelLevelBar(
		buttonX: number,
		buttonWidth: number,
		barY: number,
		barHeight: number,
		level: number,
		isMuted: boolean
	): void {
		const bar = channelLevelBarBox(buttonX, buttonWidth);
		const fillColor = isMuted
			? this.patternColors.patternEmpty
			: this.patternColors.patternNote || this.patternColors.patternText;
		const clamped = Math.min(1, Math.max(0, level));
		const fillWidth = Math.round(bar.width * clamped);
		if (fillWidth <= 0) return;

		const fillX = bar.x + (bar.width - fillWidth) / 2;
		this.fillRectWithAlpha(fillX, barY, fillWidth, barHeight, fillColor, isMuted ? 0.35 : 0.85);
	}

	drawChannelSeparators(
		rowString: string,
		canvasHeight: number,
		virtualChannelGroups?: VirtualChannelGroup[]
	): void {
		const channelPositions = this.calculateChannelPositions(rowString);

		if (channelPositions.length === 0 || this.channelSeparatorWidth <= 0) return;

		const groupBoundaryIndices = new Set<number>();
		if (virtualChannelGroups) {
			for (const group of virtualChannelGroups) {
				if (group.virtualChannelIndices.length > 0) {
					groupBoundaryIndices.add(group.virtualChannelIndices[0]);
				}
			}
		}

		const hasVirtualGroups =
			virtualChannelGroups &&
			virtualChannelGroups.some((g) => g.virtualChannelIndices.length > 1);

		this.save();

		const margin = SEPARATOR_MARGIN;
		const startY = this.lineHeight;

		const separatorXs = [
			...channelPositions,
			...this.anchorSeparatorXs.filter((anchorX) => !channelPositions.includes(anchorX))
		];
		const partStartXs = this.partSpans(rowString)
			.slice(1)
			.map(({ x }) => x + margin);
		for (let i = 0; i < separatorXs.length; i++) {
			const x = Math.floor(separatorXs[i] - margin) + 0.5;
			const channelIndex = channelPositions.indexOf(separatorXs[i]);
			const isGroupBoundary = channelIndex >= 0 && groupBoundaryIndices.has(channelIndex);

			if (partStartXs.includes(separatorXs[i])) {
				this.ctx.strokeStyle =
					this.patternColors.patternRowNum || this.patternColors.patternText;
				this.ctx.lineWidth = this.channelSeparatorWidth + 1;
				this.ctx.setLineDash([]);
			} else if (hasVirtualGroups && !isGroupBoundary) {
				this.ctx.strokeStyle =
					this.patternColors.patternChannelSeparator || this.patternColors.patternEmpty;
				this.ctx.lineWidth = Math.max(1, this.channelSeparatorWidth - 1);
				this.ctx.setLineDash([4, 4]);
			} else {
				this.ctx.strokeStyle =
					this.patternColors.patternChannelSeparator || this.patternColors.patternEmpty;
				this.ctx.lineWidth = this.channelSeparatorWidth;
				this.ctx.setLineDash([]);
			}

			this.beginPath();
			this.moveTo(x, startY);
			this.lineTo(x, canvasHeight);
			this.stroke();
		}

		this.ctx.setLineDash([]);
		this.restore();
	}

	private roleSignalColor(isMuted: boolean): string {
		if (isMuted) return this.patternColors.patternEmpty;
		return this.patternColors.patternNote || this.patternColors.patternText;
	}

	private channelHeaderButton(
		index: number,
		channelPositions: number[],
		separatorMargin: number
	): { x: number; y: number; width: number; height: number } | null {
		if (index < 0 || index >= channelPositions.length) return null;
		const channelStart = channelPositions[index];
		const channelEnd = this.channelColumnEnd(index, channelPositions);
		const x = Math.max(0, channelStart - separatorMargin);
		const end = channelEnd < this.canvasWidth ? channelEnd - separatorMargin : this.canvasWidth;
		const width = end - x;
		const height = this.lineHeight - 4;
		const y = (this.lineHeight - height) / 2;
		if (width <= 0) return null;
		return { x, y, width, height };
	}

	private collectHeaderBuses(data: ChannelLabelData): HeaderBus[] {
		const buses: HeaderBus[] = [];
		let laneOffset = 0;
		for (const route of data.headerRoutes ?? []) {
			const indices = [...new Set([route.fromIndex, ...route.toIndices])];
			buses.push({
				fromIndices: [route.fromIndex],
				toIndices: route.toIndices,
				lane: route.lane,
				arrow: route.arrow,
				label: route.label,
				color: this.headerRouteColor(
					route.tone,
					indices.every((index) => data.channelMuted[index])
				)
			});
			laneOffset = Math.max(laneOffset, route.lane + 1);
		}
		for (const { sourceIndices, voiceIndices } of roleDrives(
			data.virtualChannelGroups,
			data.channelRoleMarks
		)) {
			buses.push({
				fromIndices: sourceIndices,
				toIndices: voiceIndices,
				lane: laneOffset,
				arrow: true,
				color: this.roleSignalColor(
					sourceIndices.every((index) => data.channelMuted[index])
				)
			});
		}
		return buses;
	}

	private drawHeaderBuses(
		buses: HeaderBus[],
		channelPositions: number[],
		separatorMargin: number
	): void {
		if (buses.length === 0) return;
		this.save();
		this.ctx.lineCap = 'butt';
		this.ctx.lineJoin = 'miter';
		this.ctx.setLineDash([]);
		const previousFont = this.ctx.font;
		this.setFont(previousFont.replace(/(\d+(?:\.\d+)?)px/, '9px'));
		this.setTextBaseline('middle');
		for (const bus of buses) {
			this.drawHeaderBus(bus, channelPositions, separatorMargin);
		}
		this.restore();
	}

	private drawHeaderBus(
		bus: HeaderBus,
		channelPositions: number[],
		separatorMargin: number
	): void {
		const buttons = new Map<number, { x: number; width: number }>();
		for (const index of new Set([...bus.fromIndices, ...bus.toIndices])) {
			const button = this.channelHeaderButton(index, channelPositions, separatorMargin);
			if (!button) return;
			buttons.set(index, button);
		}
		const centerOf = (button: { x: number; width: number }) => button.x + button.width / 2;
		const entries = [...buttons.entries()];
		const docks = new Map<number, number>();
		for (const [index, button] of entries) {
			const others = entries.filter(([otherIndex]) => otherIndex !== index);
			const focus = others.length
				? others.reduce((sum, [, other]) => sum + centerOf(other), 0) / others.length
				: centerOf(button);
			docks.set(
				index,
				headerRouteDockX(
					button.x,
					button.width,
					focus < centerOf(button) ? 'left' : 'right'
				)
			);
		}
		const arrowXs = bus.arrow
			? bus.toIndices
					.filter((index) => !bus.fromIndices.includes(index))
					.map((index) => docks.get(index))
					.filter((x): x is number => x !== undefined)
			: [];
		const xs = [...new Set(docks.values())];
		const left = Math.min(...xs);
		const right = Math.max(...xs);
		if (right - left < 4 && !bus.label) return;
		const top = this.lineHeight;
		const floor = top + CHANNEL_LEVEL_STRIP_HEIGHT + 4 + bus.lane * HEADER_BUS_LANE_PITCH;
		for (const x of xs) {
			const landsOnArrow = arrowXs.some((arrowX) => Math.abs(arrowX - x) < 0.5);
			this.beginPath();
			this.moveTo(x, landsOnArrow ? top + HEADER_ARROW_LENGTH : top);
			this.lineTo(x, floor);
			this.stroke(bus.color, 1.5);
		}
		if (right - left >= 4) {
			this.beginPath();
			this.moveTo(left, floor);
			this.lineTo(right, floor);
			this.stroke(bus.color, 1.5);
		}
		for (const x of arrowXs) {
			this.fillArrowHead(x, top, 0, -1, bus.color);
		}
		if (!bus.label) return;
		this.drawHeaderLabel(bus.label, (left + right) / 2, floor, bus.color);
	}

	private drawHeaderLabel(label: string, centerX: number, centerY: number, color: string): void {
		const textWidth = this.measureText(label);
		const pillWidth = textWidth + 8;
		const pillHeight = 11;
		const pillX = centerX - pillWidth / 2;
		const pillY = centerY - pillHeight / 2;
		this.fillRect(pillX, pillY, pillWidth, pillHeight, this.patternColors.patternBg);
		this.strokeRect(pillX, pillY, pillWidth, pillHeight, color, 1);
		this.fillText(label, pillX + 4, centerY, color);
	}

	private headerRouteColor(tone: ChannelHeaderRoute['tone'], muted: boolean): string {
		if (muted) return this.patternColors.patternEmpty;
		if (tone === 'envelope') {
			return this.patternColors.patternEnvelope || this.patternColors.patternText;
		}
		return this.patternColors.patternNoise || this.patternColors.patternText;
	}

	private fillArrowHead(x: number, y: number, ux: number, uy: number, color: string): void {
		const wing = HEADER_ARROW_LENGTH / 2;
		const px = -uy;
		const py = ux;
		const baseX = x - ux * HEADER_ARROW_LENGTH;
		const baseY = y - uy * HEADER_ARROW_LENGTH;
		this.beginPath();
		this.moveTo(x, y);
		this.lineTo(baseX + px * wing, baseY + py * wing);
		this.lineTo(baseX - px * wing, baseY - py * wing);
		this.ctx.closePath();
		this.ctx.fillStyle = color;
		this.ctx.fill();
	}

	calculateChannelPositions(rowString: string): number[] {
		return this.getRowLayout(rowString).channelPositions;
	}

	private virtualMapKey(): string {
		const map = this.virtualChannelMap;
		if (!map) return '';
		return Object.keys(map)
			.map((key) => Number(key))
			.sort((a, b) => a - b)
			.map((key) => `${key}:${map[key]}`)
			.join(',');
	}

	private getRowLayout(rowString: string): RowLayoutPixels {
		const cacheKey = `${this.ctx.font}\0${rowString}\0${this.effectColumnCounts.join(',')}\0${this.virtualMapKey()}`;
		if (cacheKey === this.layoutCacheKey) {
			this.anchorSeparatorXs = this.layoutCache.anchorSeparatorXs;
			return this.layoutCache;
		}

		const marks: Array<{
			kind: 'global' | 'channel';
			pos: number;
			fieldKey?: string;
			length?: number;
		}> = [];
		const channelTextEndPositions: number[] = [];
		PatternTemplateParser.walkRow(
			rowString,
			this.schema,
			this.effectColumnCounts,
			{
				onGlobalField(key, field, pos) {
					marks.push({ kind: 'global', pos, fieldKey: key, length: field.length });
				},
				onChannelStart(_index, pos) {
					marks.push({ kind: 'channel', pos });
				},
				onChannelField(channelIndex, _key, field, pos) {
					channelTextEndPositions[channelIndex] = pos + field.length;
				}
			},
			this.virtualChannelMap
		);

		this.prepareGlyphCache();
		const xAt: number[] = [10];
		for (let i = 0; i < rowString.length; i++) {
			xAt.push(xAt[i] + this.measureGlyph(rowString[i]));
		}

		const channelPositions: number[] = [];
		const globalColumns: Array<{ fieldKey: string; x: number; width: number }> = [];
		for (const mark of marks) {
			const x = xAt[mark.pos] ?? 10;
			if (mark.kind === 'channel') {
				channelPositions.push(x);
			} else if (mark.fieldKey && mark.length) {
				const end = xAt[mark.pos + mark.length] ?? x;
				globalColumns.push({ fieldKey: mark.fieldKey, x, width: end - x });
			}
		}

		const anchorSeparatorXs = marks.flatMap(({ kind, pos }, index) =>
			kind === 'global' && marks[index - 1]?.kind === 'channel' ? [xAt[pos] ?? 10] : []
		);
		const channelTextEnds = channelPositions.map(
			(x, index) => xAt[channelTextEndPositions[index]] ?? x
		);
		const layout = { channelPositions, channelTextEnds, globalColumns, anchorSeparatorXs };
		this.layoutCacheKey = cacheKey;
		this.layoutCache = layout;
		this.anchorSeparatorXs = anchorSeparatorXs;
		return layout;
	}

	private channelColumnEnd(index: number, channelPositions: number[]): number {
		const start = channelPositions[index] ?? 0;
		let end =
			index < channelPositions.length - 1 ? channelPositions[index + 1] : this.canvasWidth;
		for (const anchorX of this.anchorSeparatorXs) {
			if (anchorX > start && anchorX < end) end = anchorX;
		}
		return end;
	}

	private isAlternateRow(rowIndex: number): boolean {
		return rowIndex % 4 === 0;
	}

	private drawRowBackground(data: RowRenderData): void {
		if (this.isAlternateRow(data.rowIndex)) {
			this.fillRect(
				0,
				data.y,
				this.canvasWidth,
				this.lineHeight,
				this.patternColors.patternAlternate
			);
		}

		if (
			data.selectionStartCol !== null &&
			data.selectionStartCol !== undefined &&
			data.selectionEndCol !== null &&
			data.selectionEndCol !== undefined
		) {
			const startCol = Math.min(data.selectionStartCol, data.selectionEndCol);
			const endCol = Math.max(data.selectionStartCol, data.selectionEndCol);

			if (startCol < data.cellPositions.length && endCol < data.cellPositions.length) {
				const firstCell = data.cellPositions[startCol];
				const lastCell = data.cellPositions[endCol];
				const selectionX = Math.floor(firstCell.x);
				const selectionWidth = Math.ceil(lastCell.x + lastCell.width) - selectionX;

				if (this.selectionStyle === 'filled') {
					this.fillRectWithAlpha(
						selectionX,
						data.y,
						selectionWidth,
						this.lineHeight,
						this.patternColors.patternCellSelected,
						0.25
					);
				}
			}
		} else if (data.isSelected) {
			this.fillRect(
				0,
				data.y,
				this.canvasWidth,
				this.lineHeight,
				this.patternColors.patternSelected
			);
		}

		if (
			data.isSelected &&
			data.selectedColumn < data.cellPositions.length &&
			(data.selectionStartCol === null || data.selectionStartCol === undefined)
		) {
			const cellPos = data.cellPositions[data.selectedColumn];
			this.fillRect(
				cellPos.x - 1,
				data.y,
				cellPos.width + 2,
				this.lineHeight,
				this.patternColors.patternCellSelected
			);
		}
	}

	private drawInvertedSelectionOverlay(data: RowRenderData): void {
		if (this.selectionStyle !== 'inverted') return;
		if (
			data.selectionStartCol === null ||
			data.selectionStartCol === undefined ||
			data.selectionEndCol === null ||
			data.selectionEndCol === undefined
		)
			return;

		const startCol = Math.min(data.selectionStartCol, data.selectionEndCol);
		const endCol = Math.max(data.selectionStartCol, data.selectionEndCol);
		if (startCol >= data.cellPositions.length || endCol >= data.cellPositions.length) return;

		const firstCell = data.cellPositions[startCol];
		const lastCell = data.cellPositions[endCol];
		const selectionX = Math.floor(firstCell.x);
		const selectionWidth = Math.ceil(lastCell.x + lastCell.width) - selectionX;

		this.save();
		this.ctx.globalCompositeOperation = 'difference';
		this.fillRect(selectionX, data.y, selectionWidth, this.lineHeight, '#ffffff');
		this.restore();
	}

	private drawRowText(data: RowRenderData): void {
		this.prepareGlyphCache();
		let x = 10;
		let segmentIndex = 0;
		let currentSegment = data.segments[0];
		const originalAlpha = this.ctx.globalAlpha;
		const channelIndexByChar = this.buildChannelIndexByChar(data.rowString);
		const baseY = data.y + this.lineHeight / 2;
		const emptyNoteYOffset =
			this.emptyNoteAlignment === 'baseline' ? this.getEmptyNoteBaselineOffset() : 0;
		const run = new MonospaceTextRun((text, textX, textY, color, alpha) => {
			this.ctx.globalAlpha = alpha;
			this.fillText(text, textX, textY, color);
		});

		for (let i = 0; i < data.rowString.length; i++) {
			const char = data.rowString[i];

			if (char === ' ') {
				run.skip();
				x += this.measureGlyph(' ');
				continue;
			}

			while (currentSegment && i >= currentSegment.end) {
				segmentIndex++;
				currentSegment = data.segments[segmentIndex];
			}

			const channelIndex = channelIndexByChar[i] ?? -1;
			const isMuted = channelIndex >= 0 && data.channelMuted[channelIndex];

			const alpha = isMuted ? originalAlpha * 0.4 : originalAlpha;
			const color = this.determineCharColor(char, data, currentSegment, i);
			const fieldText = currentSegment
				? data.rowString.substring(currentSegment.start, currentSegment.end)
				: '';
			const y = fieldText === '---' ? baseY + emptyNoteYOffset : baseY;
			run.add(char, x, y, color, alpha);
			if (!this.isMonospace) run.flush();
			x += this.measureGlyph(char);
		}

		run.flush();

		this.ctx.globalAlpha = originalAlpha;
	}

	private getEmptyNoteBaselineOffset(): number {
		if (this.emptyNoteBaselineOffset !== null) {
			return this.emptyNoteBaselineOffset;
		}
		this.emptyNoteBaselineOffset = emptyNoteBaselineYOffset(
			this.ctx.measureText('-'),
			this.ctx.measureText('.'),
			this.lineHeight * 0.12
		);
		return this.emptyNoteBaselineOffset;
	}

	private buildChannelIndexByChar(rowString: string): Int16Array {
		const indices = new Int16Array(rowString.length);
		indices.fill(-1);

		PatternTemplateParser.walkRow(
			rowString,
			this.schema,
			this.effectColumnCounts,
			{
				onChannelField(channelIndex, _key, field, pos) {
					const end = Math.min(pos + field.length, rowString.length);
					for (let i = pos; i < end; i++) {
						indices[i] = channelIndex;
					}
				}
			},
			this.virtualChannelMap
		);

		return indices;
	}

	private getEmptyFieldColor(data: RowRenderData): string {
		if (data.isSelected) {
			return this.patternColors.patternEmptySelected;
		}
		return this.isAlternateRow(data.rowIndex)
			? this.patternColors.patternAlternateEmpty
			: this.patternColors.patternEmpty;
	}

	private determineCharColor(
		char: string,
		data: RowRenderData,
		currentSegment: FieldSegment | undefined,
		index: number
	): string {
		let color = this.patternColors.patternText;
		if (currentSegment) {
			color = currentSegment.color;
		}

		const fieldText = currentSegment
			? data.rowString.substring(currentSegment.start, currentSegment.end)
			: '';

		const field = currentSegment
			? resolveSchemaField(this.schema, currentSegment.fieldKey)
			: undefined;

		const isEmptyField = fieldText && fieldText.split('').every((c) => c === '.' || c === '-');

		if ((char === '.' || char === '-') && isEmptyField) {
			const isAtomic = field?.selectable === 'atomic';
			if (isAtomic) {
				if (fieldText === '---') {
					return this.getEmptyFieldColor(data);
				} else {
					return color;
				}
			} else {
				return this.getEmptyFieldColor(data);
			}
		}

		if (currentSegment && !isEmptyField) {
			const isNoteField = field?.type === 'note';
			const isEffectField = isEffectFieldKey(currentSegment.fieldKey, this.schema);

			if (char === '.' && isEffectField) {
				return this.getEmptyFieldColor(data);
			}

			if (isNoteField) {
				if (fieldText === 'OFF' || fieldText === '===') {
					return this.patternColors.patternNoteOff;
				}

				if (
					(char === '.' || char === '-') &&
					!isSoundingNoteName(parseNoteFromString(fieldText).noteName)
				) {
					return this.getEmptyFieldColor(data);
				}
			}

			const isTableField = currentSegment?.fieldKey === 'table';
			if (isTableField && fieldText === '0') {
				return this.patternColors.patternTableOff;
			}
		}

		return color;
	}
}
