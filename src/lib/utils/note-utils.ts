import { NoteName } from '../models/song';

const MIDI_PITCH_TO_NOTE_NAME: NoteName[] = [
	NoteName.C,
	NoteName.CSharp,
	NoteName.D,
	NoteName.DSharp,
	NoteName.E,
	NoteName.F,
	NoteName.FSharp,
	NoteName.G,
	NoteName.GSharp,
	NoteName.A,
	NoteName.ASharp,
	NoteName.B
];

export const LOWEST_NOTE = '0-0';
export const HIGHEST_NOTE = 'H-H';

const UNPITCHED_NOTE_TEXTS: Partial<Record<NoteName, string>> = {
	[NoteName.None]: '---',
	[NoteName.Off]: 'OFF',
	[NoteName.Release]: '===',
	[NoteName.Lowest]: LOWEST_NOTE,
	[NoteName.Highest]: HIGHEST_NOTE
};

const UNPITCHED_NOTE_NAMES = new Map<string, NoteName>([
	['R--', NoteName.Off],
	...Object.entries(UNPITCHED_NOTE_TEXTS).map(([name, text]): [string, NoteName] => [
		text,
		Number(name)
	])
]);

export const TUNING_TABLE_NOTE_COUNT = 96;

/** The octaves that a chip can play. Its tuning table starts at C of the lowest one. */
export interface OctaveRange {
	min: number;
	max: number;
}

export const DEFAULT_OCTAVE_RANGE: OctaveRange = { min: 1, max: 8 };

export function octaveRangeNoteCount(range: OctaveRange): number {
	return (range.max - range.min + 1) * 12;
}

export function noteToTuningTableIndex(
	noteName: NoteName,
	octave: number,
	range = DEFAULT_OCTAVE_RANGE
): number | null {
	if (!isPitchedNoteName(noteName)) {
		return null;
	}
	const noteIndex = (octave - range.min) * 12 + (noteName - NoteName.C);
	if (noteIndex < 0 || noteIndex >= octaveRangeNoteCount(range)) {
		return null;
	}
	return noteIndex;
}

export function tuningTableIndexToNote(
	noteIndex: number,
	range = DEFAULT_OCTAVE_RANGE
): {
	noteName: NoteName;
	octave: number;
} | null {
	if (noteIndex < 0 || noteIndex >= octaveRangeNoteCount(range)) {
		return null;
	}
	return {
		octave: Math.floor(noteIndex / 12) + range.min,
		noteName: (noteIndex % 12) + NoteName.C
	};
}

/** Every octave that at least one of the chips has */
export function combinedOctaveRange(ranges: (OctaveRange | undefined)[]): OctaveRange {
	const known = ranges.map((range) => range ?? DEFAULT_OCTAVE_RANGE);
	if (known.length === 0) return DEFAULT_OCTAVE_RANGE;
	return {
		min: Math.min(...known.map((range) => range.min)),
		max: Math.max(...known.map((range) => range.max))
	};
}

export function nearestOctave(octave: number, range = DEFAULT_OCTAVE_RANGE): number {
	return Math.min(range.max, Math.max(range.min, octave));
}

/** The same note in the nearest octave that the chip has. Leaves notes without an octave alone. */
export function fitNoteString(noteStr: string, range?: OctaveRange): string {
	const { noteName, octave } = parseNoteFromString(noteStr);
	if (!isPitchedNoteName(noteName)) return noteStr;
	return formatNoteFromEnum(noteName, nearestOctave(octave, range));
}

/**
 * Fits the note to the octaves of the chip. Octaves below -1 have negative numbers, which no MIDI
 * keyboard sends but the app's own keyboard does.
 */
export function midiNoteToNoteNameAndOctave(
	midiNote: number,
	range = DEFAULT_OCTAVE_RANGE
): { noteName: NoteName; octave: number } | null {
	if (!Number.isInteger(midiNote) || midiNote > 127) return null;
	const octave = Math.floor(midiNote / 12) - 1;
	const noteName = MIDI_PITCH_TO_NOTE_NAME[midiNote - (octave + 1) * 12];
	return { noteName, octave: nearestOctave(octave, range) };
}

export function midiNoteToNoteString(
	midiNote: number,
	range = DEFAULT_OCTAVE_RANGE
): string | null {
	const parsed = midiNoteToNoteNameAndOctave(midiNote, range);
	if (!parsed) return null;
	return formatNoteFromEnum(parsed.noteName, parsed.octave);
}

export function noteStringToMidiNote(noteStr: string): number | null {
	const { noteName, octave } = parseNoteFromString(noteStr);
	if (!isPitchedNoteName(noteName)) return null;
	return (octave + 1) * 12 + (noteName - NoteName.C);
}

/** Negative octaves are written like c_5 and c+5, so that every note is three characters wide */
export function formatNoteFromEnum(noteName: NoteName, octave: number): string {
	const notes = [
		'---',
		'OFF',
		'C-',
		'C#',
		'D-',
		'D#',
		'E-',
		'F-',
		'F#',
		'G-',
		'G#',
		'A-',
		'A#',
		'B-'
	];
	const unpitched = UNPITCHED_NOTE_TEXTS[noteName];
	if (unpitched) return unpitched;
	if (octave >= 0) return notes[noteName] + octave;
	const natural = notes[noteName].toLowerCase().replace('-', '_').replace('#', '+');
	return natural + -octave;
}

export function isPitchedNoteName(noteName: NoteName): boolean {
	return noteName >= NoteName.C && noteName <= NoteName.B;
}

export function isSoundingNoteName(noteName: NoteName): boolean {
	return (
		isPitchedNoteName(noteName) || noteName === NoteName.Lowest || noteName === NoteName.Highest
	);
}

export function parseNoteFromString(noteStr: string): { noteName: NoteName; octave: number } {
	const unpitched = UNPITCHED_NOTE_NAMES.get(noteStr);
	if (unpitched !== undefined) {
		return { noteName: unpitched, octave: 0 };
	}

	const negativeMatch = noteStr.match(/^([a-g])([_+])([1-9])$/);
	if (negativeMatch) {
		const [, letter, accidental, octave] = negativeMatch;
		return {
			noteName: parseNoteName(letter.toUpperCase() + (accidental === '+' ? '#' : '-')),
			octave: -parseInt(octave, 10)
		};
	}

	const sharpMatch = noteStr.match(/^([A-G]#)(\d)$/);
	if (sharpMatch) {
		return {
			noteName: parseNoteName(sharpMatch[1]),
			octave: parseInt(sharpMatch[2], 10)
		};
	}

	const naturalMatch = noteStr.match(/^([A-G]-)(\d)$/);
	if (naturalMatch) {
		return {
			noteName: parseNoteName(naturalMatch[1]),
			octave: parseInt(naturalMatch[2], 10)
		};
	}

	return { noteName: NoteName.None, octave: 0 };
}

function parseNoteName(noteStr: string): NoteName {
	const notes: Record<string, NoteName> = {
		'C-': NoteName.C,
		'C#': NoteName.CSharp,
		'D-': NoteName.D,
		'D#': NoteName.DSharp,
		'E-': NoteName.E,
		'F-': NoteName.F,
		'F#': NoteName.FSharp,
		'G-': NoteName.G,
		'G#': NoteName.GSharp,
		'A-': NoteName.A,
		'A#': NoteName.ASharp,
		'B-': NoteName.B
	};
	return notes[noteStr] ?? NoteName.None;
}
