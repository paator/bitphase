import { AY_CHIP_SCHEMA, resolveAYTuningTable } from '@/lib/chips/ay/schema';
import { PT3_MODE_SETTING } from '@/lib/chips/ay/song-settings';
import { Project } from '@/lib/models/project';
import { Instrument, Note, NoteName, Pattern, Song, type SongSequence } from '@/lib/models/song';

function makeSong(
	lengths: readonly number[],
	sequence: Omit<SongSequence, 'patternOrderColors'>
): Song {
	const song = new Song(AY_CHIP_SCHEMA);
	song.chipType = 'ay';
	song.tuningTableIndex = 2;
	song.tuningTable = resolveAYTuningTable(2, 1773400, 440);
	song.setSetting(PT3_MODE_SETTING, true);
	song.sequence = { ...sequence, patternOrderColors: {} };
	song.patterns = lengths.map((length, id) => {
		const pattern = new Pattern(id, length, AY_CHIP_SCHEMA);
		for (let row = 0; row < length; row += 8) {
			const cell = pattern.channels[0].rows[row];
			cell.note = new Note(NoteName.C + ((row / 8 + id) % 12), 4);
			cell.instrument = 1;
			cell.volume = 15;
		}
		return pattern;
	});
	return song;
}

export function makeTurboSoundProject(): Project {
	const instrument = new Instrument('01', 'Lead', 'ay');
	instrument.macros = { volume: { values: [15, 12, 9], loop: 2 } };
	const first = makeSong([64, 32], {
		patternOrder: [0, 0, 1, 1],
		loopPointId: 2,
		initialSpeed: 4
	});
	const second = makeSong([128, 32], {
		patternOrder: [0, 1, 1, 1, 1],
		loopPointId: 1,
		initialSpeed: 2
	});
	return new Project(
		'Separate orders',
		'',
		[first, second],
		2,
		[0, 0, 1, 1],
		[],
		{},
		[instrument],
		4
	);
}
