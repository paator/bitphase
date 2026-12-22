import { describe, expect, it } from 'vitest';
import { PT3_MODE_SETTING } from '@/lib/chips/ay/song-settings';
import { captureSongRegisterFrames } from '@/lib/services/file/ay/psg-export';
import { convertVT2String } from '@/lib/services/file/modules/vt-converter';
import { Effect, type Song } from '@/lib/models/song';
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
type Row = Song['patterns'][number]['channels'][number]['rows'][number];

const EMPTY = '--- .... ....';

const tone = (registers: number[]) => registers[0]! | (registers[1]! << 8);
const volume = (registers: number[]) => registers[8]!;

async function play(
	rows: string[],
	pt3Mode: boolean,
	read: (registers: number[]) => number,
	edit: (rows: Row[]) => void = () => {}
): Promise<number[]> {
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
	project.songs[0]!.setSetting(PT3_MODE_SETTING, pt3Mode);
	edit(project.songs[0]!.patterns[0]!.channels[0]!.rows);
	const capture = await captureSongRegisterFrames(project, 0, { modules });
	return capture.frames.map((frame) => read(frame.registers));
}

const cases = [
	{
		name: 'on duration 0',
		rows: ['C-4 1..F ....', '--- .... 6.02', EMPTY],
		read: volume,
		expected: [15, 15, 15, 15, 15, 15, 15, 15, 15]
	},
	{
		name: 'on/off after a slide',
		rows: ['C-4 1..F 11.4', '--- .... 6.21', EMPTY],
		read: tone,
		expected: [479, 483, 487, 479, 479, 479, 479, 479, 479]
	},
	{
		name: 'a slide after on/off',
		rows: ['C-4 1..F 6.21', '--- .... 11.4', EMPTY],
		read: volume,
		expected: [15, 15, 0, 15, 15, 15, 15, 15, 15]
	},
	{
		name: 'a slide while on/off has the channel off',
		rows: ['C-4 1..F 6.15', '--- .... 11.4', EMPTY, 'C-4 .... ....'],
		read: volume,
		expected: [15, 0, 0, 0, 0, 0, 0, 0, 0, 15, 15, 15]
	},
	{
		name: 'repeated on/off while the channel is off',
		rows: ['C-4 1..F 6.11', '--- .... 6.31', EMPTY],
		read: volume,
		expected: [15, 0, 15, 0, 0, 0, 15, 15, 15]
	},
	{
		name: 'plain on/off',
		rows: ['C-4 1..F 6.21', EMPTY],
		read: volume,
		expected: [15, 15, 0, 15, 15, 0]
	}
];

const slide = () => new Effect(1, 1, 4);
const portamento = () => new Effect('P'.charCodeAt(0), 1, 0x10);
const onOff = () => new Effect(6, 0, 0x21);

describe('on/off command', () => {
	describe.each([
		{ mode: 'PT3', pt3Mode: true },
		{ mode: 'standard', pt3Mode: false }
	])('in one effect column in $mode mode', ({ pt3Mode }) => {
		it.each(cases)('plays $name like Vortex Tracker', async ({ rows, read, expected }) => {
			expect(await play(rows, pt3Mode, read)).toEqual(expected);
		});
	});

	describe('next to a slide in another effect column', () => {
		const rows = ['C-4 1..F ....', EMPTY, EMPTY];
		const placements = [
			{ name: 'on the same row', slideRow: 0, onOffRow: 0, slideColumn: 0 },
			{ name: 'when on/off starts later', slideRow: 0, onOffRow: 1, slideColumn: 0 },
			{ name: 'when the slide starts later', slideRow: 1, onOffRow: 0, slideColumn: 0 },
			{ name: 'with the columns swapped', slideRow: 0, onOffRow: 1, slideColumn: 1 }
		];

		it.each(placements)('runs both $name', async ({ slideRow, onOffRow, slideColumn }) => {
			const place = (target: Row[]) => {
				for (const row of target) row.effects = [null, null];
				target[slideRow]!.effects[slideColumn] = slide();
				target[onOffRow]!.effects[1 - slideColumn] = onOff();
			};
			const volumes = await play(rows, false, volume, place);
			const tones = await play(rows, false, tone, place);
			const heard = tones.filter((_, tick) => volumes[tick]! > 0);
			const slideTicks = tones.map((_, tick) => 479 + 4 * Math.max(0, tick - slideRow * 3));
			expect(volumes).toEqual(
				tones.map((_, tick) => (tick >= onOffRow * 3 && tick % 3 === 2 ? 0 : 15))
			);
			expect(heard).toEqual(slideTicks.filter((_, tick) => volumes[tick]! > 0));
		});

		it('reaches the new note with portamento and on/off on one row', async () => {
			const tones = await play(
				['C-4 1..F ....', 'D-4 .... ....', EMPTY],
				false,
				tone,
				(target) => {
					target[1]!.effects = [portamento(), onOff()];
				}
			);
			expect(tones[0]).toBe(479);
			expect(tones.at(-2)).toBe(428);
		});
	});

	it('stops only the slide in its own column', async () => {
		const tones = await play(['C-4 1..F ....', EMPTY, EMPTY], false, tone, (target) => {
			for (const row of target) row.effects = [null, null];
			target[0]!.effects[1] = slide();
			target[1]!.effects[1] = onOff();
		});
		expect(tones).toEqual([479, 483, 487, 479, 479, 479, 479, 479, 479]);
	});
});
