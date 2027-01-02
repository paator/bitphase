import { describe, it, expect } from 'vitest';
import {
	fitNoteString,
	midiNoteToNoteNameAndOctave,
	midiNoteToNoteString,
	noteStringToMidiNote,
	noteToTuningTableIndex,
	parseNoteFromString,
	formatNoteFromEnum,
	tuningTableIndexToNote,
	TUNING_TABLE_NOTE_COUNT
} from '@/lib/utils/note-utils';
import { combinedOctaveRange, octaveRangeNoteCount } from '@/lib/utils/octave-range';
import { NoteName } from '@/lib/models/song';

describe('lowest and highest notes', () => {
	it('are written as 0-0 and H-H', () => {
		expect(formatNoteFromEnum(NoteName.Lowest, 0)).toBe('0-0');
		expect(formatNoteFromEnum(NoteName.Highest, 0)).toBe('H-H');
		expect(parseNoteFromString('0-0')).toEqual({ noteName: NoteName.Lowest, octave: 0 });
		expect(parseNoteFromString('H-H')).toEqual({ noteName: NoteName.Highest, octave: 0 });
	});

	it('have no place in the tuning table and stay the same on every chip', () => {
		for (const note of ['0-0', 'H-H']) {
			const { noteName, octave } = parseNoteFromString(note);
			expect(noteToTuningTableIndex(noteName, octave)).toBeNull();
			expect(noteStringToMidiNote(note)).toBeNull();
			expect(fitNoteString(note, { min: -5, max: 8 })).toBe(note);
		}
	});
});

describe('note-utils MIDI', () => {
	describe('noteStringToMidiNote', () => {
		it('reverses midiNoteToNoteString for every tracker note', () => {
			for (let midiNote = 24; midiNote < 24 + TUNING_TABLE_NOTE_COUNT; midiNote++) {
				expect(noteStringToMidiNote(midiNoteToNoteString(midiNote)!)).toBe(midiNote);
			}
		});

		it('returns null for a row without a pitch', () => {
			expect(noteStringToMidiNote('OFF')).toBeNull();
			expect(noteStringToMidiNote('---')).toBeNull();
		});
	});

	describe('midiNoteToNoteNameAndOctave', () => {
		it('returns null for midiNote greater than 127', () => {
			expect(midiNoteToNoteNameAndOctave(128)).toBeNull();
		});

		it('maps MIDI 60 (C4) to C and octave 4', () => {
			const result = midiNoteToNoteNameAndOctave(60);
			expect(result).not.toBeNull();
			expect(result!.noteName).toBe(NoteName.C);
			expect(result!.octave).toBe(4);
		});

		it('moves MIDI notes below the range to the lowest octave', () => {
			expect(midiNoteToNoteString(0)).toBe('C-1');
			expect(midiNoteToNoteString(14)).toBe('D-1');
			expect(midiNoteToNoteString(14, { min: -5, max: 8 })).toBe('D-0');
		});

		it('maps MIDI 69 (A4) to A and octave 4', () => {
			const result = midiNoteToNoteNameAndOctave(69);
			expect(result).not.toBeNull();
			expect(result!.noteName).toBe(NoteName.A);
			expect(result!.octave).toBe(4);
		});

		it('maps MIDI 61 to C# and octave 4', () => {
			const result = midiNoteToNoteNameAndOctave(61);
			expect(result).not.toBeNull();
			expect(result!.noteName).toBe(NoteName.CSharp);
			expect(result!.octave).toBe(4);
		});

		it('moves MIDI notes above the range to the highest octave', () => {
			expect(midiNoteToNoteString(121)).toBe('C#8');
		});

		it('maps all 12 pitch classes correctly', () => {
			const expected: [number, NoteName][] = [
				[60, NoteName.C],
				[61, NoteName.CSharp],
				[62, NoteName.D],
				[63, NoteName.DSharp],
				[64, NoteName.E],
				[65, NoteName.F],
				[66, NoteName.FSharp],
				[67, NoteName.G],
				[68, NoteName.GSharp],
				[69, NoteName.A],
				[70, NoteName.ASharp],
				[71, NoteName.B]
			];
			for (const [midiNote, noteName] of expected) {
				const result = midiNoteToNoteNameAndOctave(midiNote);
				expect(result!.noteName).toBe(noteName);
			}
		});
	});

	describe('tuning table note range', () => {
		it('maps C-1 to index 0 and C-4 to index 36', () => {
			expect(noteToTuningTableIndex(NoteName.C, 1)).toBe(0);
			expect(noteToTuningTableIndex(NoteName.C, 4)).toBe(36);
		});

		it('rejects notes outside the 96-entry tuning table', () => {
			expect(noteToTuningTableIndex(NoteName.C, 0)).toBeNull();
			expect(noteToTuningTableIndex(NoteName.A, 0)).toBeNull();
			expect(noteToTuningTableIndex(NoteName.B, 9)).toBeNull();
			expect(noteToTuningTableIndex(NoteName.C, 9)).toBeNull();
		});

		it('round-trips tuning table indices', () => {
			for (const index of [0, 36, TUNING_TABLE_NOTE_COUNT - 1]) {
				const note = tuningTableIndexToNote(index);
				expect(note).not.toBeNull();
				expect(noteToTuningTableIndex(note!.noteName, note!.octave)).toBe(index);
			}
		});

		it('parses sharp note strings without a dash before the octave', () => {
			const parsed = parseNoteFromString('A#8');
			expect(parsed.noteName).toBe(NoteName.ASharp);
			expect(parsed.octave).toBe(8);
			expect(noteToTuningTableIndex(parsed.noteName, parsed.octave)).toBe(94);
		});
	});

	describe('negative octaves', () => {
		const range = { min: -5, max: 8 };

		it('writes them in three characters and reads them back', () => {
			expect(tuningTableIndexToNote(0, range)).toEqual({ noteName: NoteName.C, octave: -5 });
			expect(formatNoteFromEnum(NoteName.C, -5)).toBe('c_5');
			expect(formatNoteFromEnum(NoteName.CSharp, -1)).toBe('c+1');
			for (let index = 0; index < octaveRangeNoteCount(range); index++) {
				const { noteName, octave } = tuningTableIndexToNote(index, range)!;
				const text = formatNoteFromEnum(noteName, octave);
				expect(text).toHaveLength(3);
				expect(parseNoteFromString(text)).toEqual({ noteName, octave });
				expect(midiNoteToNoteString(noteStringToMidiNote(text)!, range)).toBe(text);
			}
		});

		it('moves notes to the nearest octave of a chip', () => {
			expect(fitNoteString('c_5')).toBe('C-1');
			expect(fitNoteString('d+1')).toBe('D#1');
			expect(fitNoteString('E-9')).toBe('E-8');
			expect(fitNoteString('c_5', range)).toBe('c_5');
			expect(fitNoteString('OFF')).toBe('OFF');
			expect(fitNoteString('---')).toBe('---');
		});

		it('combines the octaves of the chips in a project', () => {
			expect(combinedOctaveRange([undefined, range])).toEqual(range);
			expect(combinedOctaveRange([undefined])).toEqual({ min: 1, max: 8 });
		});
	});

	describe('midiNoteToNoteString', () => {
		it('returns null for invalid midiNote', () => {
			expect(midiNoteToNoteString(128)).toBeNull();
		});

		it('returns tracker format for MIDI 60', () => {
			const result = midiNoteToNoteString(60);
			expect(result).toBe('C-4');
		});

		it('returns tracker format for MIDI 69', () => {
			const result = midiNoteToNoteString(69);
			expect(result).toBe('A-4');
		});

		it('matches formatNoteFromEnum for valid range', () => {
			for (const midiNote of [24, 60, 72, 108]) {
				const str = midiNoteToNoteString(midiNote);
				const parsed = midiNoteToNoteNameAndOctave(midiNote);
				expect(parsed).not.toBeNull();
				expect(str).toBe(formatNoteFromEnum(parsed!.noteName, parsed!.octave));
			}
		});
	});
});
