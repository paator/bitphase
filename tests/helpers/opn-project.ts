import { OPN_CHIP_SCHEMA } from '@/lib/chips/opn/schema';
import type { OpnInstrument } from '@/lib/chips/opn/patch';
import { Project } from '@/lib/models/project';
import { Instrument, Note, NoteName, Pattern, Song } from '@/lib/models/song';

export function makeOpnSong(noteChannels: number[], rows = 4): Song {
	const song = new Song(OPN_CHIP_SCHEMA);
	song.chipType = 'opn';
	song.interruptFrequency = 50;
	const pattern = new Pattern(0, rows, OPN_CHIP_SCHEMA);
	for (const channel of noteChannels) {
		const row = pattern.channels[channel]!.rows[0]!;
		row.note = new Note(NoteName.A, 4);
		row.instrument = 1;
	}
	song.patterns = [pattern];
	return song;
}

export function makeOpnInstrument(voice: Partial<OpnInstrument> = {}, id = '01'): Instrument {
	return Object.assign(new Instrument(id, 'Lead', 'opn'), { opn: voice });
}

export function makeOpnProject(songs: Song[], instruments = [makeOpnInstrument()]): Project {
	return new Project('OPN', '', songs, 0, [0], [], {}, instruments, 1);
}
