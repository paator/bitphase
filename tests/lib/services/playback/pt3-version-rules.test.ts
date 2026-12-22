import { describe, expect, it } from 'vitest';
import { PT3_MODE_SETTING } from '@/lib/chips/ay/song-settings';
import { captureSongRegisterFrames } from '@/lib/services/file/ay/psg-export';
import { convertVT2String, loadPT3File } from '@/lib/services/file/modules/vt-converter';
import { encodePt3 } from '@/lib/services/file/modules/pt3-export';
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

function makeProject(version: string, commands: string[]): Project {
	const project = convertVT2String(
		[
			'[Module]',
			'VortexTrackerII=1',
			`Version=${version}`,
			'Title=t',
			'Author=a',
			'NoteTable=1',
			'Speed=3',
			'PlayOrder=L0',
			'',
			'[Ornament1]',
			'L0',
			'',
			'[Sample1]',
			'TnE +000_ +00_ F_ L',
			'',
			'[Pattern0]',
			...commands.map(
				(command, index) =>
					`${index ? '....' : '0100'}|..|${index ? '--- ....' : 'C-4 1E.F'} ${command}|${EMPTY}|${EMPTY}`
			),
			''
		].join('\n')
	);
	expect(project.songs[0]!.getSetting(PT3_MODE_SETTING)).toBe(true);
	return project;
}

const tone = (registers: number[]) => registers[0]! | (registers[1]! << 8);
const envelope = (registers: number[]) => registers[11]! | (registers[12]! << 8);

async function play(project: Project, read: (registers: number[]) => number): Promise<number[]> {
	const { frames } = await captureSongRegisterFrames(project, 0, { modules });
	return frames.map(({ registers }) => read(registers));
}

async function reimport(project: Project): Promise<Project> {
	const bytes = encodePt3(project);
	return loadPT3File({ arrayBuffer: async () => bytes.buffer } as File);
}

describe('PT3 3.7 playback rules', () => {
	it.each([
		['3.5', [479, 479, 479, 479, 479, 479]],
		['3.6', [479, 479, 479, 479, 479, 479]],
		['3.7', [479, 483, 483, 483, 483, 483]]
	])('plays a delay 0 tone slide from a %s module', async (version, expected) => {
		expect(await play(makeProject(version, ['1..4', '....']), tone)).toEqual(expected);
	});

	it('still stops a running slide with a corrected delay 0 slide', async () => {
		const project = makeProject('3.6', ['11.4', '1..4', '....']);
		expect(await play(project, tone)).toEqual([479, 483, 487, 491, 491, 491, 491, 491, 491]);
	});

	it.each([
		['3.5', null],
		['3.6', { delay: 1, parameter: 0x10 }],
		['3.7', { delay: 1, parameter: 0x10 }]
	])('imports portamento without a note from a %s module', (version, expected) => {
		const [effect] = makeProject(version, ['....', '3110']).songs[0]!.patterns[0]!.channels[0]!
			.rows[1]!.effects;
		if (expected) expect(effect).toMatchObject(expected);
		else expect(effect).toBeNull();
	});

	it('does not move an envelope slide with delay 0', async () => {
		const project = makeProject('3.7', ['9..8', '91.8', '9..8']);
		expect(await play(project, envelope)).toEqual([
			256, 256, 256, 256, 264, 272, 280, 280, 280
		]);
	});

	it.each([
		['tone slides', ['1..4', '11.4', '1..4', '2..4'], tone],
		['envelope slides', ['9..8', '91.8', '9..8', '....'], envelope]
	] as const)('exports delay 0 %s unchanged', async (_name, commands, read) => {
		const project = makeProject('3.7', [...commands]);
		expect(await play(await reimport(project), read)).toEqual(await play(project, read));
	});

	it('marks the exported module as 3.7 without TurboSound patterns', () => {
		const bytes = encodePt3(makeProject('3.5', ['....']));
		expect(String.fromCharCode(...bytes.slice(0, 14))).toBe('ProTracker 3.7');
		expect(bytes[0x62]).toBe(0x20);
	});

	it('imports positions above 3F as 3F, so the song stays editable', () => {
		const project = makeProject('3.7', ['4.50', '4.3F']);
		const rows = project.songs[0]!.patterns[0]!.channels[0]!.rows;
		expect(rows.slice(0, 2).map(({ effects }) => effects[0]!.parameter)).toEqual([0x3f, 0x3f]);
		expect(() => encodePt3(project)).not.toThrow();
	});
});
