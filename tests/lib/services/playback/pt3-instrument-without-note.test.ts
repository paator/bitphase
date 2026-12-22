import { describe, expect, it } from 'vitest';
import {
	clearInstrumentsWithoutNotes,
	writeNotesForPt3Instruments
} from '@/lib/chips/ay/pt3-instruments';
import { AY_PT3_PATTERN_SCHEMA } from '@/lib/chips/ay/schema';
import { PT3_MODE_SETTING } from '@/lib/chips/ay/song-settings';
import { captureSongRegisterFrames } from '@/lib/services/file/ay/psg-export';
import { encodePt3 } from '@/lib/services/file/modules/pt3-export';
import { convertPT3ToVT2 } from '@/lib/services/file/modules/pt3-to-vt2';
import { convertVT2String } from '@/lib/services/file/modules/vt-converter';
import AYAudioDriver from '../../../../public/ay/ay-audio-driver.js';
import AYChipRegisterState from '../../../../public/ay/ay-chip-register-state.js';
import AyumiState from '../../../../public/ay/ayumi-state.js';
import VirtualChannelMixer from '../../../../public/ay/virtual-channel-mixer.js';
import TrackerPatternProcessor from '../../../../public/tracker/tracker-pattern-processor.js';

const modules = {
	AyumiState,
	AYAudioDriver,
	AYChipRegisterState,
	TrackerPatternProcessor,
	VirtualChannelMixer
};
const EMPTY = '--- .... ....';

function makeProject(cells: readonly string[], pt3Mode = true) {
	const rows = cells.map((cell) => `....|..|${cell} ....|${EMPTY}|${EMPTY}`);
	const project = convertVT2String(
		[
			'[Module]\nVersion=3.7\nNoteTable=2\nSpeed=1\nPlayOrder=L0\n',
			'[Sample1]\nTnE +000_ +00_ F_\nTnE +000_ +00_ E_ L\n',
			'[Sample2]\nTnE +000_ +00_ 9_\nTnE +000_ +00_ 8_ L\n',
			`[Pattern0]\n${rows.join('\n')}\n`
		].join('\n')
	);
	project.songs[0]!.setSetting(PT3_MODE_SETTING, pt3Mode);
	return project;
}

async function volumes(project: ReturnType<typeof makeProject>): Promise<number[]> {
	const { frames } = await captureSongRegisterFrames(project, 0, { modules });
	return frames.map(({ registers }) => registers[8]!);
}

const column = (project: ReturnType<typeof makeProject>) =>
	project.songs[0]!.patterns[0]!.channels[0]!.rows.map(({ note, instrument }) => [
		note.name,
		instrument
	]);

describe('instrument on a row without a note', () => {
	const cells = ['C-4 1..F', '--- ....', '--- 2...', '--- ....', 'D-4 ....', '--- ....'];

	it('does nothing in PT3 mode and still works outside it', async () => {
		expect(await volumes(makeProject(cells))).toEqual([15, 14, 14, 14, 15, 14]);
		expect(await volumes(makeProject(cells, false))).toEqual([15, 14, 9, 8, 9, 8]);
	});

	it('is accepted together with OFF, as in Vortex', async () => {
		const played = await volumes(makeProject(['C-4 1..F', 'R-- 2...', 'C-4 ....']));
		expect(played).toEqual([15, 0, 9]);
	});

	it('is left out of the exported module', async () => {
		const project = makeProject(cells);
		const exported = convertVT2String(convertPT3ToVT2(encodePt3(project).buffer));
		expect(column(exported)[2]).toEqual([0, 0]);
		expect(await volumes(exported)).toEqual(await volumes(project));
	});

	it('is skipped when playback starts in the middle', () => {
		const resolve = AY_PT3_PATTERN_SCHEMA.resolveChannelRow!;
		expect(resolve({ note: { name: 0 }, instrument: 2 }).instrument).toBe(0);
		expect(resolve({ note: { name: 5 }, instrument: 2 }).instrument).toBe(2);
	});

	it('keeps a restored instrument', () => {
		const state = new AyumiState(3);
		state.pt3Mode = true;
		state.setInstruments(makeProject(cells).instruments);
		const driver = new AYAudioDriver();
		const row = { note: { name: 0, octave: 0 }, instrument: 2 };
		driver._processInstrument(state, 0, row);
		expect(state.channelInstruments[0]).toBe(-1);
		driver._processInstrument(state, 0, { ...row, restoresPlayback: true });
		expect(state.channelInstruments[0]).toBe(1);
	});

	it('sounds the same after turning the mode on or off', async () => {
		const free = makeProject(
			['C-4 1..F', '--- 2...', '--- ....', 'R-- ....', '--- 1...', 'D-4 ....'],
			false
		);
		const before = await volumes(free);
		writeNotesForPt3Instruments(free.songs[0]!.patterns);
		free.songs[0]!.setSetting(PT3_MODE_SETTING, true);
		expect(await volumes(free)).toEqual(before);

		const pt3 = makeProject(cells);
		const pt3Before = await volumes(pt3);
		clearInstrumentsWithoutNotes(pt3.songs[0]!.patterns);
		pt3.songs[0]!.setSetting(PT3_MODE_SETTING, false);
		expect(await volumes(pt3)).toEqual(pt3Before);
	});
});
