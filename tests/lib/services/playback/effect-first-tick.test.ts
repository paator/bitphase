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
const SPEED = 6;
const EMPTY = '--- .... ....';

const code = (letter: string) => letter.charCodeAt(0);
const tone = (registers: number[]) => registers[0]! | (registers[1]! << 8);
const envelope = (registers: number[]) => registers[11]! | (registers[12]! << 8);
const volume = (registers: number[]) => registers[8]! & 15;

async function playSecondRow(
	column: 'channel' | 'envelope',
	effect: Effect,
	read: (registers: number[]) => number,
	envelopeValue = '....'
): Promise<number[]> {
	const rows = ['0100|..|C-4 1E.F ....', `${envelopeValue}|..|${EMPTY}`];
	const project = convertVT2String(
		[
			'[Module]',
			'VortexTrackerII=1',
			'Version=3.6',
			'NoteTable=1',
			`Speed=${SPEED}`,
			'PlayOrder=L0',
			'',
			'[Ornament1]',
			'L1,2,3,4,5,6,7,8',
			'',
			'[Sample1]',
			'TnE +000_ +00_ F_ L',
			'',
			'[Pattern0]',
			...rows.map((row) => `${row}|${EMPTY}|${EMPTY}`),
			''
		].join('\n')
	);
	const song = project.songs[0]!;
	song.setSetting(PT3_MODE_SETTING, false);
	const pattern = song.patterns[0]!;
	if (column === 'channel') {
		pattern.channels[0]!.rows[1]!.effects = [effect];
	} else {
		pattern.patternRows[1]!.envelopeEffect = effect;
	}
	const capture = await captureSongRegisterFrames(project, 0, { modules });
	return capture.frames.slice(SPEED).map((frame) => read(frame.registers));
}

describe('first tick of an effect', () => {
	it.each([
		['tone slide', 'channel', new Effect(1, 1, 4), tone, [479, 483, 487, 491, 495, 499]],
		[
			'tone vibrato',
			'channel',
			new Effect(code('V'), 1, 0x24),
			tone,
			[479, 481, 483, 481, 479, 477]
		],
		[
			'envelope slide',
			'envelope',
			new Effect(1, 1, 4),
			envelope,
			[256, 260, 264, 268, 272, 276]
		],
		[
			'envelope vibrato',
			'envelope',
			new Effect(code('V'), 1, 0x24),
			envelope,
			[256, 258, 260, 258, 256, 254]
		]
	] as const)('holds the current value for %s', async (_name, column, effect, read, expected) => {
		expect(await playSecondRow(column, effect, read)).toEqual(expected);
	});

	it.each([
		[1, [256, 272, 288, 304, 320, 336]],
		[2, [256, 256, 272, 272, 288, 288]]
	])('holds the old period for envelope portamento with delay %i', async (delay, expected) => {
		const effect = new Effect(code('P'), delay, 16);
		expect(await playSecondRow('envelope', effect, envelope, '0200')).toEqual(expected);
	});

	it('ends envelope portamento on the target period', async () => {
		const effect = new Effect(code('P'), 1, 0x80);
		expect(await playSecondRow('envelope', effect, envelope, '0200')).toEqual([
			256, 384, 512, 512, 512, 512
		]);
	});

	it('moves volume on the first tick of a volume slide', async () => {
		expect(await playSecondRow('channel', new Effect(8, 1, 1), volume)).toEqual([
			14, 13, 12, 11, 10, 9
		]);
	});
});

describe('effect tables', () => {
	it.each([
		['tone slide', 'channel', 1, 1, tone, [479, 480, 482, 485, 489, 494]],
		['tone slide with delay 2', 'channel', 1, 2, tone, [479, 479, 480, 480, 482, 482]],
		['detune', 'channel', code('D'), 0, tone, [352, 353, 354, 355, 356, 357]],
		['volume slide', 'channel', 8, 1, volume, [14, 12, 9, 5, 0, 0]],
		['envelope slide', 'envelope', 1, 1, envelope, [256, 257, 259, 262, 266, 271]]
	] as const)(
		'starts %s from the first row',
		async (_name, column, type, delay, read, expected) => {
			const effect = new Effect(type, delay, 0, 0);
			expect(await playSecondRow(column, effect, read)).toEqual(expected);
		}
	);
});
