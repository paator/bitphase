import { describe, expect, it } from 'vitest';
import { AYConverter } from '@/lib/chips/ay/adapter';
import { AY_CHIP_SCHEMA } from '@/lib/chips/ay/schema';
import { Note, NoteName, Pattern } from '@/lib/models/song';
import type { GenericPattern, GenericRow } from '@/lib/models/song/generic';
import { applyInstrumentChange } from '@/lib/services/pattern/change-instrument-service';

function row(note: string, instrument: number): GenericRow {
	return { note, instrument };
}

function pattern(): GenericPattern {
	return {
		id: 0,
		length: 4,
		channels: [
			{
				rows: [row('C-4', 0), row('---', 2), row('OFF', 0), row('===', 3)]
			},
			{
				rows: [row('D-4', 1), row('---', 0), row('OFF', 4), row('R--', 0)]
			}
		],
		patternRows: [{}, {}, {}, {}]
	};
}

describe('applyInstrumentChange', () => {
	it('writes the instrument on pitched notes and rows that already have one', () => {
		const generic = pattern();

		expect(
			applyInstrumentChange(generic, {
				channelIndexes: [0],
				minRow: 0,
				maxRow: 3,
				instrument: 5
			})
		).toBe(true);

		expect(generic.channels[0]?.rows.map((item) => item.instrument)).toEqual([5, 5, 0, 5]);
		expect(generic.channels[1]?.rows.map((item) => item.instrument)).toEqual([1, 0, 4, 0]);
	});

	it('clears instruments when the chosen value is none', () => {
		const generic = pattern();

		expect(
			applyInstrumentChange(generic, {
				channelIndexes: [1],
				minRow: 0,
				maxRow: 3,
				instrument: 0
			})
		).toBe(true);

		expect(generic.channels[1]?.rows.map((item) => item.instrument)).toEqual([0, 0, 0, 0]);
		expect(generic.channels[0]?.rows.map((item) => item.instrument)).toEqual([0, 2, 0, 3]);
	});

	it('leaves the pattern alone when every targeted row already has that instrument', () => {
		const generic = pattern();

		expect(
			applyInstrumentChange(generic, {
				channelIndexes: [1],
				minRow: 0,
				maxRow: 0,
				instrument: 1
			})
		).toBe(false);
		expect(generic.channels[1]?.rows[0]?.instrument).toBe(1);
	});

	it('ignores channels and rows outside the selection', () => {
		const generic = pattern();

		applyInstrumentChange(generic, {
			channelIndexes: [4],
			minRow: 0,
			maxRow: 1,
			instrument: 9
		});
		applyInstrumentChange(generic, {
			channelIndexes: [0],
			minRow: 8,
			maxRow: 9,
			instrument: 9
		});

		expect(generic.channels[0]?.rows.map((item) => item.instrument)).toEqual([0, 2, 0, 3]);
	});

	it('round-trips through the pattern converter', () => {
		const source = new Pattern(0, 2, AY_CHIP_SCHEMA);
		source.channels[0]!.rows[0]!.note = new Note(NoteName.C, 4);
		source.channels[0]!.rows[1]!.note = new Note(NoteName.Off, 0);
		source.channels[0]!.rows[1]!.instrument = 2;
		source.channels[1]!.rows[0]!.note = new Note(NoteName.D, 4);

		const converter = new AYConverter();
		const generic = converter.toGeneric(source);
		applyInstrumentChange(generic, {
			channelIndexes: [0],
			minRow: 0,
			maxRow: 1,
			instrument: 7
		});
		const updated = converter.fromGeneric(generic);

		expect(updated.channels[0]?.rows[0]?.instrument).toBe(7);
		expect(updated.channels[0]?.rows[1]?.instrument).toBe(7);
		expect(updated.channels[1]?.rows[0]?.instrument).toBe(0);
	});
});
