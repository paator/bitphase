import { describe, expect, it } from 'vitest';
import { PT3_MODE_SETTING } from '@/lib/chips/ay/song-settings';
import { captureSongRegisterFrames } from '@/lib/services/file/ay/psg-export';
import { convertVT2String } from '@/lib/services/file/modules/vt-converter';
import type { Pattern } from '@/lib/models/song';
import type { Project } from '@/lib/models/project';
import AyumiState from '../../../../public/ay/ayumi-state.js';
import AYAudioDriver from '../../../../public/ay/ay-audio-driver.js';
import AYChipRegisterState from '../../../../public/ay/ay-chip-register-state.js';
import TrackerPatternProcessor from '../../../../public/tracker/tracker-pattern-processor.js';
import VirtualChannelMixer from '../../../../public/ay/virtual-channel-mixer.js';

const modules = {
	AyumiState,
	AYAudioDriver,
	AYChipRegisterState,
	TrackerPatternProcessor,
	VirtualChannelMixer
};
const EMPTY = '--- .... ....';
const NOISE_3 = 'TNe +000_ +03_ F_ L';
const NOISE_20 = 'TNe +000_ +14_ F_ L';
const ENVELOPE = 'TnE +000_ +00_ F_ L';
const ENVELOPE_DRIFT = 'Tne +000_ +05^ F_ L';

const noise = (registers: number[]) => registers[6]! & 31;
const envelope = (registers: number[]) => registers[11]! | (registers[12]! << 8);
const volume = (channel: number) => (registers: number[]) => registers[8 + channel]!;

async function play(
	samples: string[],
	rows: string[],
	pt3Mode: boolean,
	edit: (pattern: Pattern, project: Project) => void = () => {}
): Promise<number[][]> {
	const project = convertVT2String(
		[
			'[Module]',
			'VortexTrackerII=1',
			'Version=3.6',
			'NoteTable=1',
			'Speed=3',
			'PlayOrder=L0',
			'',
			...samples.flatMap((sample, index) => [`[Sample${index + 1}]`, sample, '']),
			'[Pattern0]',
			...rows,
			''
		].join('\n')
	);
	const song = project.songs[0]!;
	song.setSetting(PT3_MODE_SETTING, pt3Mode);
	edit(song.patterns[0]!, project);
	const capture = await captureSongRegisterFrames(project, 0, { modules });
	return capture.frames.map((frame) => frame.registers);
}

describe.each([
	{ mode: 'PT3', pt3Mode: true },
	{ mode: 'standard', pt3Mode: false }
])('silent AY channel in $mode mode', ({ pt3Mode }) => {
	it('leaves the shared noise to the other channels after a note off', async () => {
		const frames = await play(
			[NOISE_3, NOISE_20],
			[
				`....|..|C-4 1..F ....|${EMPTY}|C-4 2..F ....`,
				`....|..|${EMPTY}|${EMPTY}|R-- .... ....`,
				`....|..|${EMPTY}|${EMPTY}|${EMPTY}`
			],
			pt3Mode
		);
		expect(frames.map(noise)).toEqual([20, 20, 20, 3, 3, 3, 3, 3, 3]);
	});

	it('leaves the shared envelope alone after a note off', async () => {
		const frames = await play(
			[ENVELOPE, ENVELOPE_DRIFT],
			[
				`0100|..|C-4 1E.F ....|C-4 2..F ....|${EMPTY}`,
				`....|..|${EMPTY}|R-- .... ....|${EMPTY}`,
				`....|..|${EMPTY}|${EMPTY}|${EMPTY}`
			],
			pt3Mode
		);
		expect(frames.map(envelope)).toEqual([261, 266, 271, 256, 256, 256, 256, 256, 256]);
	});

	it('leaves the shared noise alone while on/off mutes the channel', async () => {
		const frames = await play(
			[NOISE_3, NOISE_20],
			[`....|..|C-4 1..F ....|${EMPTY}|C-4 2..F 6.21`, `....|..|${EMPTY}|${EMPTY}|${EMPTY}`],
			pt3Mode
		);
		expect(frames.map(noise)).toEqual([20, 20, 3, 20, 20, 3]);
	});
});

describe('AY channel at volume 0', () => {
	it('keeps its instrument running without playing it', async () => {
		const frames = await play(
			[NOISE_3, NOISE_20, ENVELOPE_DRIFT],
			[
				`0100|..|C-4 1..F ....|C-4 3..F ....|C-4 2..F ....`,
				`....|..|${EMPTY}|--- ...0 ....|--- ...0 ....`,
				`....|..|${EMPTY}|--- ...F ....|--- ...F ....`
			],
			false,
			(pattern) => {
				pattern.patternRows[0]!.envelopeValue = 0x100;
			}
		);
		expect(frames.map(volume(2))).toEqual([15, 15, 15, 0, 0, 0, 15, 15, 15]);
		expect(frames.map(noise)).toEqual(Array(9).fill(20));
		expect(frames.map(envelope)).toEqual([261, 266, 271, 276, 281, 286, 291, 296, 301]);
	});

	it('continues volume macros from where they would have been', async () => {
		const frames = await play(
			[ENVELOPE],
			[
				`....|..|C-4 1..F ....|${EMPTY}|${EMPTY}`,
				`....|..|--- ...0 ....|${EMPTY}|${EMPTY}`,
				`....|..|--- ...F ....|${EMPTY}|${EMPTY}`
			],
			false,
			(_pattern, project) => {
				project.instruments[0]!.macros!.volume = {
					values: [15, 14, 13, 12, 11, 10, 9, 8, 7],
					loop: 8
				};
			}
		);
		expect(frames.map(volume(0))).toEqual([15, 14, 13, 0, 0, 0, 9, 8, 7]);
	});
});
