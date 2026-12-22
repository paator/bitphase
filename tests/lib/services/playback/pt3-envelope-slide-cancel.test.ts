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
const START = `0100|..|C-4 1E.F ....|${EMPTY}|${EMPTY}`;

async function envelopePeriods(rows: string[], mutedChannel?: number): Promise<number[]> {
	class Driver extends AYAudioDriver {
		processPatternRow(...args: Parameters<AYAudioDriver['processPatternRow']>) {
			if (mutedChannel !== undefined) args[0].channelMuted[mutedChannel] = true;
			super.processPatternRow(...args);
		}
	}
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
			'TnE +000_ +00_ F_ L',
			'',
			'[Pattern0]',
			...rows,
			''
		].join('\n')
	);
	project.songs[0]!.setSetting(PT3_MODE_SETTING, true);
	const capture = await captureSongRegisterFrames(project, 0, {
		modules: { ...modules, AYAudioDriver: Driver }
	});
	return capture.frames.map(({ registers }) => registers[11]! | (registers[12]! << 8));
}

describe('PT3 envelope slide next to a new envelope on the same row', () => {
	it('is cancelled by an envelope on a later channel', async () => {
		const row = `0200|..|--- .... 91.4|C-4 1E.F ....|${EMPTY}`;
		expect(await envelopePeriods([START, row])).toEqual([256, 256, 256, 512, 512, 512]);
	});

	it.each([
		['the same channel', `0200|..|C-4 1E.F 91.4|${EMPTY}|${EMPTY}`],
		['an earlier channel', `0200|..|C-4 1E.F ....|--- .... 91.4|${EMPTY}`]
	])('runs with an envelope on %s', async (_name, row) => {
		expect(await envelopePeriods([START, row])).toEqual([256, 256, 256, 512, 516, 520]);
	});

	it('runs when the later channel only turns its envelope off', async () => {
		const row = `....|..|--- .... 91.4|C-4 1F.F ....|${EMPTY}`;
		expect(await envelopePeriods([START, row])).toEqual([256, 256, 256, 256, 260, 264]);
	});

	it('runs when the later channel is muted and sets no envelope', async () => {
		const row = `0200|..|--- .... 91.4|C-4 1E.F ....|${EMPTY}`;
		expect(await envelopePeriods([START, row], 1)).toEqual([256, 256, 256, 256, 260, 264]);
	});
});
