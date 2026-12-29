import type { NoteName } from '../models/song';
import { parseNoteFromString, formatNoteFromEnum, isPitchedNoteName } from './note-utils';

export function noteToEnvelopePeriod(
	noteIndex: number,
	tuningTable: number[],
	fractional = false
): number {
	if (noteIndex < 0 || noteIndex >= tuningTable.length) {
		return 0;
	}
	const period = tuningTable[noteIndex] / 16;
	return fractional ? period : Math.round(period);
}

export function envelopePeriodToNote(envelopePeriod: number, tuningTable: number[]): number | null {
	if (envelopePeriod === 0) {
		return null;
	}

	let nearestNote = -1;
	let bestDistance = Infinity;

	for (let i = 0; i < tuningTable.length; i++) {
		const period = tuningTable[i] / 16;
		const noteEnvelopePeriod = Number.isInteger(envelopePeriod) ? Math.round(period) : period;
		if (noteEnvelopePeriod === envelopePeriod) {
			return i;
		}

		const distance = Math.abs(noteEnvelopePeriod - envelopePeriod);
		if (distance < bestDistance) {
			bestDistance = distance;
			nearestNote = i;
		}
	}

	return nearestNote >= 0 ? nearestNote : null;
}

export function noteStringToEnvelopePeriod(
	noteStr: string,
	tuningTable: number[],
	currentOctave: number,
	fractional = false
): number {
	const parsed = parseNoteFromString(noteStr);
	if (!isPitchedNoteName(parsed.noteName)) {
		return 0;
	}

	const noteIndex = (parsed.octave - 1) * 12 + (parsed.noteName - 2);
	if (noteIndex < 0 || noteIndex >= tuningTable.length) {
		return 0;
	}

	return noteToEnvelopePeriod(noteIndex, tuningTable, fractional);
}

export function envelopePeriodToNoteString(
	envelopePeriod: number,
	tuningTable: number[]
): string | null {
	if (envelopePeriod === 0) {
		return null;
	}

	const noteIndex = envelopePeriodToNote(envelopePeriod, tuningTable);
	if (noteIndex === null) {
		return null;
	}

	const octave = Math.floor(noteIndex / 12) + 1;
	const noteName = (noteIndex % 12) + 2;

	if (noteName < 2 || noteName > 13) {
		return null;
	}

	return formatNoteFromEnum(noteName as NoteName, octave);
}
