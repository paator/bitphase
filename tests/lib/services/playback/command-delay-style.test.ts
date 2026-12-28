import { describe, expect, it } from 'vitest';
import { PT3_MODE_SETTING } from '@/lib/chips/ay/song-settings';
import { CommandDelayStyle } from '@/lib/models/command-delay-style';
import { Effect, EffectType } from '@/lib/models/song';
import { captureSongRegisterFrames } from '@/lib/services/file/ay/psg-export';
import { convertVT2String } from '@/lib/services/file/modules/vt-converter';
import AyumiState from '../../../../public/ay/ayumi-state.js';
import AYAudioDriver from '../../../../public/ay/ay-audio-driver.js';
import AYChipRegisterState from '../../../../public/ay/ay-chip-register-state.js';
import NesState from '../../../../public/nes/nes-state.js';
import OpllState from '../../../../public/opll/opll-state.js';
import SaaState from '../../../../public/saa/saa-state.js';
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
const { Bitphase, VortexTracker } = CommandDelayStyle;

type Column = 'channel' | 'envelope';

const tone = (registers: number[]) => registers[0]! | (registers[1]! << 8);
const envelope = (registers: number[]) => registers[11]! | (registers[12]! << 8);

async function capture(
	column: Column,
	effect: Effect,
	style?: CommandDelayStyle
): Promise<number[][]> {
	const project = convertVT2String(
		[
			'[Module]',
			'VortexTrackerII=1',
			'Version=3.7',
			'NoteTable=1',
			`Speed=${SPEED}`,
			'PlayOrder=L0',
			'',
			'[Sample1]',
			'TnE +000_ +00_ F_ L',
			'',
			'[Pattern0]',
			`0100|..|C-4 1E.F ....|${EMPTY}|${EMPTY}`,
			`....|..|D-4 .... ....|${EMPTY}|${EMPTY}`,
			''
		].join('\n')
	);
	const song = project.songs[0]!;
	song.setSetting(PT3_MODE_SETTING, false);
	if (style) song.commandDelayStyle = style;
	const pattern = song.patterns[0]!;
	if (column === 'channel') pattern.channels[0]!.rows[1]!.effects = [effect];
	else pattern.patternRows[1]!.envelopeEffect = effect;
	const { frames } = await captureSongRegisterFrames(project, 0, { modules });
	return frames.slice(SPEED).map(({ registers }) => [...registers]);
}

const steps = (values: number[]) => values.map((value) => value - values[0]!);

describe('commands delay style', () => {
	describe.each([
		['tone', 'channel', tone],
		['envelope', 'envelope', envelope]
	] as const)('in a %s slide with step length 0', (_name, column, read) => {
		it.each([
			['one step in an imported song', undefined, [0, 4, 4, 4, 4, 4]],
			['one step in the VortexTracker style', VortexTracker, [0, 4, 4, 4, 4, 4]],
			['every tick in the Bitphase style', Bitphase, [0, 4, 8, 12, 16, 20]]
		])('moves %s', async (_result, style, expected) => {
			const frames = await capture(column, new Effect(EffectType.SlideUp, 0, 4), style);
			expect(steps(frames.map(read))).toEqual(expected);
		});
	});

	const repeatingCommands = [
		['arpeggio', EffectType.Arpeggio, 0x37],
		['vibrato', EffectType.Vibrato, 0x28],
		['portamento', EffectType.Portamento, 4],
		['volume slide', EffectType.VolumeSlide, 1]
	] as const;

	it.each([
		['slide down', EffectType.SlideUp, 4] as const,
		['slide up', EffectType.SlideDown, 4] as const,
		...repeatingCommands
	])('plays 0 as 1 for %s in the Bitphase style', async (_name, effect, parameter) => {
		const zero = await capture('channel', new Effect(effect, 0, parameter), Bitphase);
		expect(zero).toEqual(await capture('channel', new Effect(effect, 1, parameter), Bitphase));
	});

	it.each(repeatingCommands)(
		'plays %s the same in both styles',
		async (_name, effect, parameter) => {
			const command = new Effect(effect, 0, parameter);
			expect(await capture('channel', command, VortexTracker)).toEqual(
				await capture('channel', command, Bitphase)
			);
		}
	);

	it.each([
		['AY', () => new AyumiState()],
		['NES', () => new NesState(null)],
		['SAA1099', () => new SaaState(null)],
		['YM2413', () => new OpllState()]
	])('survives a playback reset on %s', (_chip, createState) => {
		const state = createState();
		expect(state.resolveSlideDelay(0)).toBe(0);
		state.setCommandDelayStyle(Bitphase);
		state.reset();
		expect([0, 1, 5].map((delay) => state.resolveSlideDelay(delay))).toEqual([1, 1, 5]);
		state.setCommandDelayStyle(VortexTracker);
		expect(state.resolveSlideDelay(0)).toBe(0);
	});
});
