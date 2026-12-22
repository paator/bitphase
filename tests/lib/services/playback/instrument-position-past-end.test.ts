import { describe, expect, it } from 'vitest';
import { PT3_MODE_SETTING } from '@/lib/chips/ay/song-settings';
import { captureSongRegisterFrames } from '@/lib/services/file/ay/psg-export';
import { convertVT2String } from '@/lib/services/file/modules/vt-converter';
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

async function volumes(rows: string[], pt3Mode: boolean): Promise<number[]> {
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
			'Tne +000_ +00_ F_',
			'Tne +000_ +00_ E_ L',
			'Tne +000_ +00_ D_',
			'Tne +000_ +00_ C_',
			'',
			'[Pattern0]',
			...rows.map((row) => `....|..|${row}|${EMPTY}|${EMPTY}`),
			''
		].join('\n')
	);
	project.songs[0]!.setSetting(PT3_MODE_SETTING, pt3Mode);
	const capture = await captureSongRegisterFrames(project, 0, { modules });
	return capture.frames.map(({ registers }) => registers[8]!);
}

describe('instrument position past the last row', () => {
	it.each([
		{
			name: 'on its own row',
			rows: ['C-4 1..F ....', '--- .... 4.05', EMPTY],
			pt3: [15, 14, 13, 0, 14, 13, 12, 14, 13],
			standard: [15, 14, 13, 13, 12, 14, 13, 12, 14]
		},
		{
			name: 'exactly at the end, with a note',
			rows: ['C-4 1..F 4.04', EMPTY],
			pt3: [0, 14, 13, 12, 14, 13],
			standard: [14, 13, 12, 14, 13, 12]
		},
		{
			name: 'at the last row',
			rows: ['C-4 1..F 4.03', EMPTY],
			pt3: [12, 14, 13, 12, 14, 13],
			standard: [12, 14, 13, 12, 14, 13]
		},
		{
			name: 'on a silent channel before a new note',
			rows: ['R-- .... 4.05', 'C-4 1..F ....'],
			pt3: [0, 0, 0, 15, 14, 13],
			standard: [0, 0, 0, 15, 14, 13]
		}
	])('plays one silent tick in PT3 mode and wraps otherwise: $name', async (item) => {
		expect(await volumes(item.rows, true)).toEqual(item.pt3);
		expect(await volumes(item.rows, false)).toEqual(item.standard);
	});
});
