export const PATTERN_EDITOR_CONSTANTS = {
	FONT_SIZE: 14,
	LINE_HEIGHT_MULTIPLIER: 1.5,
	DEFAULT_CANVAS_WIDTH: 800,
	DEFAULT_CANVAS_HEIGHT: 600,
	CANVAS_PADDING: 20,
	MIN_CANVAS_HEIGHT: 200,
	CANVAS_TOP_MARGIN: 65,
	ROWS_PER_PAGE: 16
};

export interface PatternEditorCursor {
	column: number;
	fieldKey: string | null;
	/** -1 for a field that all channels share. */
	channelIndex: number;
	/** The character of the field under the cursor. */
	charOffset: number;
}
