import { NoteName } from '../../models/song';
import { formatNoteFromEnum } from '../../utils/note-utils';

export interface PianoKey {
	note: string;
	label: string;
	isBlack: boolean;
	/** Position and size in percent of the keyboard width. */
	left: number;
	width: number;
}

const WHITE_KEYS_PER_OCTAVE = 7;
const BLACK_KEY_RATIO = 0.65;
const BLACK_SEMITONES = new Set([1, 3, 6, 8, 10]);

export function pianoKeys(firstOctave: number, octaveCount: number): PianoKey[] {
	const whiteWidth = 100 / (WHITE_KEYS_PER_OCTAVE * octaveCount);
	const blackWidth = whiteWidth * BLACK_KEY_RATIO;
	let whiteCount = 0;
	return Array.from({ length: octaveCount * 12 }, (_, index) => {
		const semitone = index % 12;
		const octave = firstOctave + Math.floor(index / 12);
		const isBlack = BLACK_SEMITONES.has(semitone);
		const left = whiteCount * whiteWidth - (isBlack ? blackWidth / 2 : 0);
		if (!isBlack) whiteCount++;
		const note = formatNoteFromEnum((NoteName.C + semitone) as NoteName, octave);
		return {
			note,
			label: semitone === 0 ? note.replace('-', '') : '',
			isBlack,
			left,
			width: isBlack ? blackWidth : whiteWidth
		};
	});
}
