import type { OctaveRange } from '../../utils/octave-range';
import {
	FM_LOWEST_OCTAVE,
	FM_STEPS_PER_SEMITONE,
	FM_TUNING_A440
} from '../../../../public/ymfm/fm-pitch.js';

export const FM_OCTAVE_RANGE: OctaveRange = { min: FM_LOWEST_OCTAVE, max: 8 };

const TUNING_TABLE_LENGTH = (FM_OCTAVE_RANGE.max - FM_OCTAVE_RANGE.min + 1) * 12;
const A4_NOTE_INDEX = (4 - FM_LOWEST_OCTAVE) * 12 + 9;

export function resolveFmTuningTable(a4Hz: number): number[] {
	const shift = -12 * FM_STEPS_PER_SEMITONE * Math.log2(a4Hz / 440);
	return Array.from(
		{ length: TUNING_TABLE_LENGTH },
		(_, note) =>
			Math.round(
				(FM_TUNING_A440 + (A4_NOTE_INDEX - note) * FM_STEPS_PER_SEMITONE + shift) * 100
			) / 100
	);
}

export function fmSongTuningTable(song: { a4TuningHz?: unknown }): number[] {
	return resolveFmTuningTable(Math.min(880, Math.max(220, Number(song.a4TuningHz ?? 440))));
}
