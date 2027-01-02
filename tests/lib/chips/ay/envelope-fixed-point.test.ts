import { describe, expect, it } from 'vitest';
import { AY_CHIP } from '@/lib/chips/ay/core';
import { AYFormatter } from '@/lib/chips/ay/formatter';
import { patternEditingChip } from '@/lib/chips/ay/pt3-pattern-editing';
import { Project } from '@/lib/models/project';
import { projectStore } from '@/lib/stores/project.svelte';
import { undoRedoStore } from '@/lib/stores/undo-redo.svelte';
import { Pattern, Song } from '@/lib/models/song';
import { PatternEditingService } from '@/lib/services/pattern/pattern-editing';
import { editorStateStore } from '@/lib/stores/editor-state.svelte';
import { PatternEditorTextParser } from '@/lib/ui-rendering/pattern-editor-text-parser';
import { Cache } from '@/lib/utils/memoize';
import { FileImportService } from '@/lib/services/file/project/file-import';
import { getCoreChipByType } from '@/lib/chips/registry-core';

function setup(enabled: boolean, note: boolean, period: number) {
	const song = new Song(AY_CHIP.schema);
	song.chipType = 'ay';
	song.setSetting('envelopePitchDithering', enabled);
	const chip = patternEditingChip(AY_CHIP, song);
	const pattern = new Pattern(0, 1, chip.schema);
	pattern.patternRows[0].envelopeValue = period;
	const converter = chip.createConverter();
	const formatter = new AYFormatter();
	formatter.envelopeAsNote = note;
	formatter.tuningTable = [164];
	const parser = new PatternEditorTextParser(
		chip.schema,
		formatter,
		{} as never,
		{ measureText: (s: string) => ({ width: s.length }) } as CanvasRenderingContext2D,
		new Cache(),
		new Cache()
	);
	const generic = converter.toGeneric(pattern);
	const row = formatter.formatRow(
		generic.patternRows[0],
		generic.channels.map((c) => c.rows[0]),
		0,
		chip.schema
	);
	const cells = parser.getCellPositions(row, 0);
	const columns = cells.filter((c) => c.fieldKey === 'envelopeValue');
	function input(column: number, key: string) {
		const previous = editorStateStore.envelopeAsNote;
		editorStateStore.envelopeAsNote = note;
		try {
			const result = PatternEditingService.handleKeyInput(
				{
					pattern,
					converter,
					formatter,
					schema: chip.schema,
					selectedRow: 0,
					cellPositions: cells,
					selectedColumn: cells.indexOf(columns[column]),
					segments: parser.parseRowString(row, 0),
					tuningTable: formatter.tuningTable,
					fractionalEnvelope: enabled
				},
				key,
				''
			);
			return result?.updatedPattern.patternRows[0].envelopeValue;
		} finally {
			editorStateStore.envelopeAsNote = previous;
		}
	}
	return { row, columns, input, song, pattern };
}

describe('AY envelope fraction column', () => {
	it('keeps the original layout when disabled', () => {
		const { row, columns } = setup(false, false, 10.75);
		expect(row).toMatch(/^00 000B /);
		expect(columns).toHaveLength(4);
	});
	it('uses plain notes without a fraction marker when disabled', () => {
		const { row } = setup(false, true, 10.25);
		expect(row).toMatch(/^00 C-1 /);
	});

	it('rounds all AY patterns in one undoable change and saves only whole periods', () => {
		const first = setup(true, false, 10.25);
		const second = setup(true, false, 10.75);
		const unused = new Pattern(1, 4, AY_CHIP.schema);
		const values = [0, -1, 0.125, 10.5];
		unused.patternRows.forEach((row, i) => (row.envelopeValue = values[i]));
		first.song.patterns = [first.pattern, unused];
		second.song.patterns = [second.pattern];
		projectStore.applyProject(new Project('', '', [first.song, second.song]));
		const periods = () =>
			projectStore.patterns.flatMap((patterns) =>
				patterns.flatMap((pattern) => pattern.patternRows.map((row) => row.envelopeValue))
			);
		const enabled = () => projectStore.songs.map((s) => s.getSetting('envelopePitchDithering'));
		const rounded = [10, 0, -1, 1, 11, 11];
		projectStore.setEnvelopePitchDithering('ay', false);
		expect(periods()).toEqual(rounded);
		expect(enabled()).toEqual([false, false]);
		const saved = FileImportService.reconstructFromJson(
			JSON.stringify(projectStore.getCurrentProject()),
			getCoreChipByType
		);
		expect(saved.songs[0].patterns[1].patternRows[3].envelopeValue).toBe(11);
		expect(saved.songs[1].patterns[0].patternRows[0].envelopeValue).toBe(11);
		undoRedoStore.undo();
		expect(periods()).toEqual([10.25, ...values, 10.75]);
		expect(enabled()).toEqual([true, true]);
		undoRedoStore.redo();
		expect(periods()).toEqual(rounded);
		expect(enabled()).toEqual([false, false]);
		projectStore.setEnvelopePitchDithering('ay', true);
		expect(periods()).toEqual(rounded);
		expect(enabled()).toEqual([true, true]);
	});

	it('skips the dot and edits either part without disturbing the other', () => {
		const { row, columns, input } = setup(true, false, 10.25);
		expect(row).toMatch(/^00 000A\.4 /);
		expect(columns.map((c) => c.charIndex)).toEqual([3, 4, 5, 6, 8]);
		expect(input(3, 'B')).toBe(11.25);
		for (let n = 0; n < 16; n++) expect(input(4, n.toString(16))).toBe(10 + n / 16);
		expect(input(4, 'Delete')).toBe(10);
	});
	it('allows hex keys in the fraction cell in note view', () => {
		const { columns, input } = setup(true, true, 10.25);
		expect(columns.map((c) => c.charIndex)).toEqual([3, 8]);
		expect(input(1, 'C')).toBe(10.75);
	});
	it('round trips the numeric period and toggle without a separate stored column', () => {
		const { song, pattern, input } = setup(true, false, 10);
		pattern.patternRows[0].envelopeValue = input(4, 'F');
		song.patterns = [pattern];
		const saved = FileImportService.reconstructFromJson(
			JSON.stringify({ songs: [song] }),
			getCoreChipByType
		);
		expect(saved.songs[0].getSetting('envelopePitchDithering')).toBe(true);
		expect(saved.songs[0].patterns[0].patternRows[0].envelopeValue).toBe(10.9375);
	});
});
