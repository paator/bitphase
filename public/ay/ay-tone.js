import { isExtremeNoteIndex, tuningValueAt } from '../tracker/tracker-notes.js';

/**
 * @typedef {import('../tracker/tracker-notes.js').TuningState & {
 *   channelToneSliding?: number[],
 *   channelVibratoSliding?: number[],
 *   channelDetune?: number[]
 * }} AyToneState
 */

const TONE_MASK = 0xfff;

export const AY_TUNING_LIMITS = { lowest: TONE_MASK, highest: 1 };

/**
 * @param {number} noteIndex
 * @param {number} tone
 */
export function fitAyTone(noteIndex, tone) {
	if (!isExtremeNoteIndex(noteIndex)) return tone & TONE_MASK;
	return Math.max(AY_TUNING_LIMITS.highest, Math.min(AY_TUNING_LIMITS.lowest, tone));
}

/**
 * @param {AyToneState} state
 * @param {number} channelIndex
 * @param {number} noteIndex
 */
export function effectiveAyTone(state, channelIndex, noteIndex) {
	const baseTone = tuningValueAt(state, channelIndex, noteIndex) ?? 0;
	if (baseTone <= 0) return 0;
	const toneSliding = state.channelToneSliding?.[channelIndex] || 0;
	const vibratoSliding = state.channelVibratoSliding?.[channelIndex] || 0;
	const detune = state.channelDetune?.[channelIndex] || 0;
	return fitAyTone(noteIndex, baseTone + toneSliding + vibratoSliding + detune);
}
