import { OPLL_CHIP_SCHEMA, OPLL_DRUM_MODE_SETTING } from '@/lib/chips/opll/schema';
import { fmSongTuningTable } from '@/lib/chips/ymfm/tuning';
import { resolveSchemaForSettings } from '@/lib/chips/base/schema';
import { Project } from '@/lib/models/project';
import { Instrument, Note, NoteName, Pattern, Song } from '@/lib/models/song';

export function makeOpllSong(drumMode: boolean, noteChannels: number[], rows = 4): Song {
	const song = new Song(OPLL_CHIP_SCHEMA);
	song.chipType = 'opll';
	song.interruptFrequency = 50;
	song.a4TuningHz = 440;
	song.setSetting(OPLL_DRUM_MODE_SETTING, drumMode);
	song.tuningTable = fmSongTuningTable(song);
	const pattern = new Pattern(
		0,
		rows,
		resolveSchemaForSettings(OPLL_CHIP_SCHEMA, song.settingValues())
	);
	for (const channel of noteChannels) {
		const row = pattern.channels[channel]!.rows[0]!;
		row.note = new Note(NoteName.A, 4);
		row.instrument = 1;
	}
	song.patterns = [pattern];
	return song;
}

export function makeOpllProject(songs: Song[], patch = 8): Project {
	const instrument = Object.assign(new Instrument('01', 'Organ', 'opll'), {
		opll: { patch }
	});
	return new Project('OPLL', '', songs, 0, [0], [], {}, [instrument], 1);
}
