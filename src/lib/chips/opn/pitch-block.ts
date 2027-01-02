import { FM_BLOCK_MAX, FM_LOWEST_OCTAVE, fmTuningValue } from '../../../../public/ymfm/fm-pitch.js';
import { OPN_PITCH } from '../../../../public/opn/opn-pitch.js';
import { NoteName } from '../../models/song';
import { formatNoteFromEnum } from '../../utils/note-utils';
import { fmSongTuningTable } from '../ymfm/tuning';
import { opnClockRate } from './runtime';

type PitchSetup = { chipFrequency?: number; a4TuningHz?: unknown };

const AUTO = 'auto';
const SEMITONES = 12;

function highestNoteInBlock(block: number, setup: PitchSetup): string {
	const limit = fmTuningValue(OPN_PITCH.highestFrequency(block, opnClockRate(setup)));
	const note = fmSongTuningTable(setup).findLastIndex((value) => value >= limit);
	return formatNoteFromEnum(
		NoteName.C + (note % SEMITONES),
		FM_LOWEST_OCTAVE + Math.floor(note / SEMITONES)
	);
}

export function opnBlockOptions(setup: PitchSetup): { value: string; label: string }[] {
	return [
		{ value: AUTO, label: 'Auto' },
		...Array.from({ length: FM_BLOCK_MAX + 1 }, (_, block) => ({
			value: String(block),
			label: `${block}, notes up to ${highestNoteInBlock(block, setup)}`
		}))
	];
}

export function opnBlockOption(block: number | null): string {
	return block === null ? AUTO : String(block);
}

export function opnBlockFromOption(option: string): number | null {
	return option === AUTO ? null : Number(option);
}
