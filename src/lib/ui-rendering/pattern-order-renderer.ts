import type { Pattern } from '../models/song';
import type { getPatternOrderColors } from '../utils/pattern-order-colors';
import type { getFonts } from '../utils/fonts';
import { parseHexColor } from '../utils/hex-color';
import { BaseCanvasRenderer, type BaseRenderOptions } from './base-canvas-renderer';

export interface PatternOrderRenderOptions extends Omit<BaseRenderOptions, 'colors'> {
	colors: ReturnType<typeof getPatternOrderColors>;
	fonts: ReturnType<typeof getFonts>;
	canvasHeight: number;
	fontSize: number;
	cellWidth: number;
	cellHeight: number;
	padding: number;
	/** Positions run from left to right, as a flat strip without cell borders. */
	horizontal?: boolean;
}

export interface PatternCell {
	pattern: Pattern | undefined;
	patternId: number;
	/** The middle of the cell along the list. */
	center: number;
	isSelected: boolean;
	isHovered: boolean;
	isEditing: boolean;
	editingValue: string;
	index: number;
	isDragging?: boolean;
	orderIndexColor?: string;
	isLoopMarker?: boolean;
	isMissingPattern?: boolean;
	isDimmed?: boolean;
	/** The list takes the input, and this is where it goes. */
	isFocused?: boolean;
}

interface CellRect {
	x: number;
	y: number;
	width: number;
	height: number;
}

const DIMMED_TEXT_ALPHA = 0.5;
/** Keeps the marker of the current position beside its cell. */
const MAX_MARKER_FONT_SIZE = 14;
const CONTRAST_DARK = '#1a1a1a';
const CONTRAST_LIGHT = '#f5f5f5';

function getContrastingTextColor(hexBackground: string): string {
	const normalized = parseHexColor(hexBackground);
	if (normalized === null) return CONTRAST_DARK;
	const hex = normalized.replace(/^#/, '');
	const r = parseInt(hex.slice(0, 2), 16) / 255;
	const g = parseInt(hex.slice(2, 4), 16) / 255;
	const b = parseInt(hex.slice(4, 6), 16) / 255;
	const linear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
	const luminance = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
	return luminance > 0.4 ? CONTRAST_DARK : CONTRAST_LIGHT;
}

export class PatternOrderRenderer extends BaseCanvasRenderer {
	private fonts: ReturnType<typeof getFonts>;
	private canvasHeight: number;
	private fontSize: number;
	private cellWidth: number;
	private cellHeight: number;
	private padding: number;
	private horizontal: boolean;
	private orderColors: ReturnType<typeof getPatternOrderColors>;

	constructor(options: PatternOrderRenderOptions) {
		super(options);
		
		this.fonts = options.fonts;
		this.canvasHeight = options.canvasHeight;
		this.fontSize = options.fontSize;
		this.cellWidth = options.cellWidth;
		this.cellHeight = options.cellHeight;
		this.padding = options.padding;
		this.horizontal = options.horizontal ?? false;
		this.orderColors = options.colors;
	}

	updateCanvasHeight(canvasHeight: number): void {
		this.canvasHeight = canvasHeight;
	}

	drawBackground(canvasHeight: number): void {
		this.canvasHeight = canvasHeight;
		this.fillRect(0, 0, this.canvasWidth, canvasHeight, this.orderColors.orderBg);
	}

	drawPatternCell(cell: PatternCell): void {
		const rect = this.cellRect(cell);
		const isEmpty = cell.isMissingPattern === true;

		if (cell.isDragging) {
			this.save();
			this.ctx.globalAlpha = 0.4;
		}

		this.drawCellBackground(cell, rect);
		this.drawCellLoopMarkerAccent(cell, rect);
		this.drawCellText(cell, rect, isEmpty);
		this.drawCellEditingIndicator(cell, rect);
		this.drawCellSelectionIndicator(cell);

		if (cell.isDragging) {
			this.restore();
		}
	}

	private cellRect({ center }: PatternCell): CellRect {
		const size = { width: this.cellWidth, height: this.cellHeight };
		return this.horizontal
			? { x: center - this.cellWidth / 2, y: 0, ...size }
			: { x: this.padding, y: center - this.cellHeight / 2, ...size };
	}

	private drawCellBackground(cell: PatternCell, { x, y, width, height }: CellRect): void {
		const customColor = cell.orderIndexColor
			? parseHexColor(cell.orderIndexColor) ?? undefined
			: undefined;
		const { orderSelected, orderHovered, orderBg, orderAlternate, orderBorder, orderText } =
			this.orderColors;
		const stateColor = cell.isSelected
			? orderSelected
			: cell.isHovered
				? orderHovered
				: cell.index % 2 === 0
					? orderBg
					: orderAlternate;
		this.fillRect(x, y, width, height, customColor ?? stateColor);
		if (!this.horizontal) {
			this.strokeRectPixelPerfect(x, y, width, height, orderBorder);
		} else if (cell.isSelected) {
			this.strokeRectPixelPerfect(x, y, width, height, cell.isFocused ? orderText : orderBorder);
		}
	}

	private drawCellText(cell: PatternCell, rect: CellRect, isEmpty: boolean): void {
		let patternText: string;
		if (cell.isEditing) {
			patternText =
				cell.editingValue === ''
					? cell.patternId.toString().padStart(2, '0')
					: cell.editingValue.padStart(2, '0');
		} else {
			patternText = cell.patternId.toString().padStart(2, '0');
		}

		let textColor: string;
		if (cell.orderIndexColor) {
			textColor = getContrastingTextColor(cell.orderIndexColor);
		} else {
			textColor = isEmpty
				? this.orderColors.orderEmpty
				: this.orderColors.orderText;
		}

		this.save();
		if (cell.isDimmed) this.ctx.globalAlpha *= DIMMED_TEXT_ALPHA;
		this.setTextAlign('center');
		this.setTextBaseline('middle');
		this.fillText(
			patternText,
			rect.x + rect.width / 2,
			rect.y + rect.height / 2,
			textColor
		);
		this.restore();
	}

	private drawCellEditingIndicator(cell: PatternCell, rect: CellRect): void {
		if (!cell.isEditing) return;

		this.save();
		const borderColor = this.orderColors.orderBorder;
		this.strokeRect(
			rect.x + 1,
			rect.y + 1,
			rect.width - 2,
			rect.height - 2,
			borderColor,
			2
		);

		const patternText =
			cell.editingValue === ''
				? cell.patternId.toString().padStart(2, '0')
				: cell.editingValue.padStart(2, '0');
		const textWidth = this.measureText(patternText);
		const charWidth = textWidth / 2;
		const underlineY = rect.y + rect.height / 2 + this.fontSize / 2 + 2;
		const centerX = rect.x + rect.width / 2;
		const underlineX = centerX - charWidth;

		const underlineColor = cell.orderIndexColor
			? getContrastingTextColor(cell.orderIndexColor)
			: this.orderColors.orderText;
		this.beginPath();
		this.moveTo(underlineX, underlineY);
		this.lineTo(underlineX + charWidth * 2, underlineY);
		this.stroke(underlineColor, 1);
		this.restore();
		this.setTextAlign('center');
		this.setTextBaseline('middle');
	}

	private drawCellSelectionIndicator(cell: PatternCell): void {
		if (!cell.isSelected || this.padding === 0) return;

		this.save();
		this.setFont(`${Math.min(this.fontSize, MAX_MARKER_FONT_SIZE)}px ${this.fonts.mono}`);
		this.setTextAlign('left');
		this.setTextBaseline('middle');
		this.fillText('►', 2, cell.center, this.orderColors.orderText);
		this.restore();
		this.setTextAlign('center');
		this.setTextBaseline('middle');
	}

	private drawCellLoopMarkerAccent(cell: PatternCell, rect: CellRect): void {
		if (!cell.isLoopMarker) return;

		const markerColor = cell.orderIndexColor
			? getContrastingTextColor(cell.orderIndexColor)
			: this.orderColors.orderText;
		this.save();
		if (cell.isDimmed) this.ctx.globalAlpha *= DIMMED_TEXT_ALPHA;
		this.fillRect(rect.x + 1, rect.y + 1, 3, rect.height - 2, markerColor);
		this.restore();
	}

	/** Marks the gap that a dragged position would drop into. */
	drawDropIndicator(center: number): void {
		const line = Math.round(center) + 0.5;
		this.save();
		this.ctx.setLineDash([4, 2]);
		this.beginPath();
		if (this.horizontal) {
			this.moveTo(line, 0);
			this.lineTo(line, this.cellHeight);
		} else {
			this.moveTo(this.padding, line);
			this.lineTo(this.padding + this.cellWidth, line);
		}
		this.stroke(this.orderColors.orderText, 2);
		this.restore();
	}
}
