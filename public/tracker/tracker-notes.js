/** @typedef {{ lowest: number, highest: number }} TuningLimits */
/**
 * @typedef {{
 *   currentTuningTable: number[],
 *   tuningLimitsOf: (channelIndex: number) => TuningLimits
 * }} TuningState
 */

const NOTE_C = 2;
export const NOTE_LOWEST = 15;
export const NOTE_HIGHEST = 16;

export const LOWEST_NOTE_INDEX = -2;
export const HIGHEST_NOTE_INDEX = -3;

/** @param {number} noteIndex */
export function isExtremeNoteIndex(noteIndex) {
	return noteIndex === LOWEST_NOTE_INDEX || noteIndex === HIGHEST_NOTE_INDEX;
}

/**
 * @param {{ name: number, octave: number }} note
 * @param {number} lowestOctave
 */
export function noteIndexOf(note, lowestOctave) {
	if (note.name === NOTE_LOWEST) return LOWEST_NOTE_INDEX;
	if (note.name === NOTE_HIGHEST) return HIGHEST_NOTE_INDEX;
	return note.name - NOTE_C + (note.octave - lowestOctave) * 12;
}

/**
 * @param {TuningState} state
 * @param {number} noteIndex
 * @param {number} semitones
 */
export function offsetNoteIndex(state, noteIndex, semitones) {
	const tableLength = state.currentTuningTable.length;
	if (!isExtremeNoteIndex(noteIndex)) {
		return Math.min(tableLength - 1, Math.max(0, noteIndex + semitones));
	}
	const position = (noteIndex === LOWEST_NOTE_INDEX ? -1 : tableLength) + semitones;
	if (position < 0) return LOWEST_NOTE_INDEX;
	if (position >= tableLength) return HIGHEST_NOTE_INDEX;
	return position;
}

/**
 * @param {TuningState} state
 * @param {number} channelIndex
 * @param {number} noteIndex
 */
export function tuningValueAt(state, channelIndex, noteIndex) {
	if (noteIndex === LOWEST_NOTE_INDEX) return state.tuningLimitsOf(channelIndex).lowest;
	if (noteIndex === HIGHEST_NOTE_INDEX) return state.tuningLimitsOf(channelIndex).highest;
	return state.currentTuningTable[noteIndex] ?? null;
}
