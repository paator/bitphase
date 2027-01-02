import { beforeEach, describe, expect, it } from 'vitest';
import { getPatternEffectColumnCounts } from '@/lib/chips/base/channel-effect-columns';
import { chipForCell } from '@/lib/chips/composite/chip';
import { partLanes } from '@/lib/chips/composite/part-lanes';
import { getChipByType } from '@/lib/chips/registry';
import { Note, NoteName, Pattern, type Song } from '@/lib/models/song';
import { splitChipParts } from '@/lib/services/file/split-chip-parts';
import { ChannelSwapService } from '@/lib/services/pattern/channel-swap-service';
import { ClipboardService, type ClipboardContext } from '@/lib/services/pattern/clipboard-service';
import type { EditingContext } from '@/lib/services/pattern/editing/editing-context';
import { PatternFieldDetection } from '@/lib/services/pattern/editing/pattern-field-detection';
import { PatternTemplateParser } from '@/lib/services/pattern/editing/pattern-template-parsing';
import { clipboardStore } from '@/lib/stores/clipboard.svelte';
import {
	makeYm2203Project,
	makeYm2203Songs,
	playNote,
	SSG_CHANNEL
} from '../../../helpers/ym2203-project';

const CHIP = getChipByType('ym2203')!;
const SECOND_FM_ON_CHANNEL_1 = { 0: 2 };

class Grid {
	readonly formatter = CHIP.createFormatter();
	readonly converter;

	constructor(
		public pattern: Pattern,
		readonly virtualChannelMap: Record<number, number> = {}
	) {
		this.converter = CHIP.createConverter(virtualChannelMap);
		this.formatter.virtualChannelMap = virtualChannelMap;
	}

	rowString = (pattern: Pattern, row: number): string => {
		const generic = this.converter.toGeneric(pattern);
		return this.formatter.formatRow(
			generic.patternRows[row]!,
			generic.channels.map(({ rows }) => rows[row]!),
			row,
			CHIP.schema
		);
	};

	cells = (rowString: string) => {
		const cells: { fieldKey: string; charIndex: number }[] = [];
		const add = (fieldKey: string, length: number, start: number) => {
			const width = fieldKey === 'note' ? 1 : length;
			for (let offset = 0; offset < width; offset++) {
				cells.push({ fieldKey, charIndex: start + offset });
			}
		};
		PatternTemplateParser.walkRow(
			rowString,
			CHIP.schema,
			getPatternEffectColumnCounts(this.pattern),
			{
				onGlobalField: (key, { length }, pos) => add(key, length, pos),
				onChannelField: (_channel, key, { length }, pos) => add(key, length, pos)
			},
			this.virtualChannelMap
		);
		return cells;
	};

	editing = (pattern: Pattern, row: number, col: number): EditingContext =>
		({
			pattern,
			selectedRow: row,
			selectedColumn: col,
			cellPositions: this.cells(this.rowString(pattern, row)),
			converter: this.converter,
			formatter: this.formatter,
			schema: CHIP.schema
		}) as EditingContext;

	columnOf(fieldKey: string, channelIndex: number): number {
		const { length } = this.cells(this.rowString(this.pattern, 0));
		return Array.from({ length }, (_, column) => column).find((column) => {
			const field = PatternFieldDetection.detectFieldAtCursor(
				this.editing(this.pattern, 0, column)
			);
			return field?.fieldKey === fieldKey && field.channelIndex === channelIndex;
		})!;
	}

	clipboard(minCol: number, maxCol = minCol, row = 0): ClipboardContext {
		return {
			pattern: this.pattern,
			selectedRow: row,
			selectedColumn: minCol,
			hasSelection: maxCol > minCol,
			getSelectionBounds: () => ({ minRow: row, maxRow: row, minCol, maxCol }),
			getCellPositions: this.cells,
			getPatternRowData: this.rowString,
			createEditingContext: this.editing,
			converter: this.converter,
			formatter: this.formatter,
			schema: CHIP.schema
		};
	}

	async copy(from: [string, number], to: [string, number], row = 0): Promise<void> {
		const column = this.columnOf(...from);
		ClipboardService.copySelection(this.clipboard(column, column + 1));
		await ClipboardService.pasteSelection(
			this.clipboard(this.columnOf(...to), undefined, row),
			(pattern) => (this.pattern = pattern)
		);
	}
}

describe('YM2203 pattern grid', () => {
	let song: Song;
	let grid: Grid;
	const channelRow = (channel: number, row = 0) => grid.pattern.channels[channel]!.rows[row]!;

	beforeEach(async () => {
		clipboardStore.clear();
		[song] = (await makeYm2203Songs()) as [Song];
		grid = new Grid(song.patterns[0]!);
	});

	it('lists the FM channels, the SSG columns and then the SSG channels', () => {
		const keys = grid.cells(grid.rowString(grid.pattern, 0)).map(({ fieldKey }) => fieldKey);
		const blocks = keys.filter((key, index) => key !== keys[index - 1]);
		const firstGlobal = blocks.findIndex((key) => CHIP.schema.globalFields![key]);
		expect(CHIP.schema.channelLabels).toHaveLength(6);
		expect(blocks.slice(0, firstGlobal).filter((key) => key === 'note')).toHaveLength(3);
		expect(blocks.slice(firstGlobal).filter((key) => key === 'note')).toHaveLength(3);
	});

	it('round trips a pattern through the generic form', () => {
		playNote(song);
		playNote(song, SSG_CHANNEL, 2);
		grid.pattern.patternRows[0]!.envelopeValue = 0x123;
		const generic = grid.converter.toGeneric(grid.pattern);
		const restored = grid.converter.fromGeneric(generic);
		expect(restored).toBeInstanceOf(Pattern);
		expect(grid.converter.toGeneric(restored)).toEqual(generic);
		expect(generic.patternRows[0]!.envelopeValue).toBe(0x123);
		expect(generic.channels[SSG_CHANNEL]!.rows[0]!.instrument).toBe(2);
	});

	it('resolves every cell to the part that owns it', () => {
		const typeAt = (channel: number, map = {}) => chipForCell(CHIP, channel, map).type;
		expect([0, 1, 2, 3, 4, 5].map((channel) => typeAt(channel))).toEqual([
			...Array(3).fill('opn'),
			...Array(3).fill('ay')
		]);
		expect(typeAt(-1)).toBe('ay');
		expect(typeAt(3, SECOND_FM_ON_CHANNEL_1)).toBe('opn');
	});

	it('limits a volume pasted from the FM to the SSG range', async () => {
		channelRow(0).volume = 0x7f;
		await grid.copy(['volume', 0], ['volume', SSG_CHANNEL]);
		expect(channelRow(SSG_CHANNEL).volume).toBe(15);
		expect(channelRow(0).volume).toBe(0x7f);
	});

	it('swaps channels inside a part only', () => {
		const name = (channel: number) => (channelRow(channel).note as Note).name;
		playNote(song, 2);
		playNote(song, SSG_CHANNEL, 2);
		const column = grid.columnOf('note', 2);
		grid.pattern = ChannelSwapService.swapChannelsRight(
			grid.pattern,
			{ minRow: 0, maxRow: 0, minCol: column, maxCol: column },
			grid.clipboard(column)
		);
		expect([0, 1, 2, SSG_CHANNEL].map(name)).toEqual([
			NoteName.A,
			NoteName.None,
			NoteName.None,
			NoteName.A
		]);
	});

	it('splits into one song per part, virtual channels included', () => {
		song.virtualChannelMap = SECOND_FM_ON_CHANNEL_1;
		song.patterns = [new Pattern(0, 4, song.getSchema(), song.getEffectiveChannelLabels())];
		playNote(song, 4, 2);
		const [fm, ssg] = splitChipParts(makeYm2203Project([song])).songs;
		expect([fm!.chipType, ssg!.chipType]).toEqual(['opn', 'ay']);
		expect([fm!, ssg!].map(({ patterns }) => patterns[0]!.channels.length)).toEqual([4, 3]);
		expect(ssg!.patterns[0]!.channels[0]!.rows[0]!.instrument).toBe(2);
		expect(fm!.virtualChannelMap).toEqual(SECOND_FM_ON_CHANNEL_1);
		expect(partLanes(CHIP.schema, song.virtualChannelMap)[1]!.start).toBe(4);
	});
});
