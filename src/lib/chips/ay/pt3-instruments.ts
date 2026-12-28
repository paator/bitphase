import { Note, NoteName, type Pattern, type Row } from '../../models/song';
import { isSoundingNoteName } from '../../utils/note-utils';

const NO_INSTRUMENT = 0;

function hasInstrumentWithoutNote(row: Row): boolean {
	return Number(row.instrument) > 0 && row.note.name === NoteName.None;
}

function channelRows(patterns: readonly Pattern[]): Row[][] {
	return patterns.flatMap(({ channels }) => channels.map(({ rows }) => rows));
}

export function writeNotesForPt3Instruments(patterns: readonly Pattern[]): void {
	for (const rows of channelRows(patterns)) {
		let playing: Note | null = null;
		let pending = NO_INSTRUMENT;
		for (const row of rows) {
			if (hasInstrumentWithoutNote(row)) {
				if (playing) row.note = new Note(playing.name, playing.octave);
				else pending = Number(row.instrument);
				continue;
			}
			if (row.note.name === NoteName.None) continue;
			playing = isSoundingNoteName(row.note.name) ? row.note : null;
			if (!playing) continue;
			if (pending > 0 && !(Number(row.instrument) > 0)) row.instrument = pending;
			pending = NO_INSTRUMENT;
		}
	}
}

export function clearInstrumentsWithoutNotes(patterns: readonly Pattern[]): void {
	for (const row of channelRows(patterns).flat()) {
		if (hasInstrumentWithoutNote(row)) row.instrument = NO_INSTRUMENT;
	}
}
