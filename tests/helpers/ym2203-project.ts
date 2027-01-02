import { getChipByType } from '@/lib/chips/registry';
import { Project } from '@/lib/models/project';
import { Note, NoteName, Pattern, type Song } from '@/lib/models/song';
import type { AudioService } from '@/lib/services/audio/audio-service';
import { ProjectService } from '@/lib/services/project/project-service';
import { legacyInstrument } from './instrument-fixtures';
import { makeOpnInstrument } from './opn-project';

const silentAudio = { addChipProcessor: async () => {} } as unknown as AudioService;

export const SSG_CHANNEL = 3;

export async function addSong(type: string, songs: readonly Song[] = []): Promise<Song[]> {
	const service = new ProjectService(silentAudio);
	return [...songs, await service.createNewSong(getChipByType(type)!, songs)];
}

export async function makeYm2203Songs(count = 1): Promise<Song[]> {
	let songs: Song[] = [];
	for (let index = 0; index < count; index++) songs = await addSong('ym2203', songs);
	for (const song of songs) song.patterns = [new Pattern(0, 4, song.getSchema())];
	return songs;
}

export function playNote(song: Song, channel = 0, instrument = 1): void {
	const row = song.patterns[0]!.channels[channel]!.rows[0]!;
	row.note = new Note(NoteName.A, 4);
	row.instrument = instrument;
}

export function makeYm2203Project(songs: Song[], voices = [makeOpnInstrument()]): Project {
	const tone = legacyInstrument({
		id: '02',
		chipType: 'ay',
		rows: [{ tone: true, noise: false, envelope: false, volume: 15 }],
		loop: 0
	});
	return new Project('YM2203', '', songs, 0, [0], [], {}, [...voices, tone], 1);
}
