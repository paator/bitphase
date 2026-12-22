import { describe, expect, it } from 'vitest';
import { PT3_MODE_SETTING } from '@/lib/chips/ay/song-settings';
import { captureSongRegisterFrames } from '@/lib/services/file/ay/psg-export';
import { convertVT2String } from '@/lib/services/file/modules/vt-converter';
import { Effect } from '@/lib/models/song';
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
const PORTAMENTO = 'P'.charCodeAt(0);

const heardTone = (registers: number[]) =>
	registers[8] ? registers[0]! | (registers[1]! << 8) : null;

async function play(rows: string[], pt3Mode: boolean): Promise<(number | null)[]> {
	const project = convertVT2String(
		[
			'[Module]',
			'VortexTrackerII=1',
			'Version=3.6',
			'NoteTable=1',
			'Speed=3',
			'PlayOrder=L0',
			'',
			'[Sample1]',
			'Tne +000_ +00_ F_ L',
			'',
			'[Pattern0]',
			...rows.map((row) => `....|..|${row}|${EMPTY}|${EMPTY}`),
			''
		].join('\n')
	);
	const song = project.songs[0]!;
	song.setSetting(PT3_MODE_SETTING, pt3Mode);
	for (const row of song.patterns[0]!.channels[0]!.rows) {
		const slide = row.effects.find((effect) => effect?.effect === PORTAMENTO);
		if (slide) row.effects = [new Effect(PORTAMENTO, slide.delay, slide.parameter)];
	}
	const capture = await captureSongRegisterFrames(project, 0, { modules });
	return capture.frames.map((frame) => heardTone(frame.registers));
}

describe.each([
	{ mode: 'PT3', pt3Mode: true },
	{ mode: 'standard', pt3Mode: false }
])('portamento in $mode mode', ({ pt3Mode }) => {
	it('slides from the last note after a note off', async () => {
		const tones = await play(
			['C-4 1..F ....', 'R-- .... ....', 'E-4 .... 3110', EMPTY],
			pt3Mode
		);
		expect(tones).toEqual([479, 479, 479, null, null, null, 479, 463, 447, 431, 415, 399]);
	});

	it('slides from C-1 when that was the last note', async () => {
		const tones = await play(['C-1 1..F ....', 'D-1 .... 3140'], pt3Mode);
		const first = tones[0]!;
		expect(tones).toEqual([first, first, first, first, first - 64, first - 128]);
	});

	it('starts the first note of a channel at its own pitch', async () => {
		expect(await play(['E-4 1..F 3110', EMPTY], pt3Mode)).toEqual(Array(6).fill(379));
	});
});
