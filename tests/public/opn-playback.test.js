import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import OpnAudioDriver from '../../public/opn/opn-audio-driver.js';
import { OpnSoundEngine } from '../../public/opn/opn-engine.js';
import OpnRegisterState from '../../public/opn/opn-register-state.js';
import { OpnRegisterWriter } from '../../public/opn/opn-register-writer.js';
import OpnState from '../../public/opn/opn-state.js';
import OpnVirtualChannelMixer from '../../public/opn/opn-virtual-channel-mixer.js';
import { ymfmWasmImports } from '../../public/ymfm/ymfm-wasm-imports.js';
import EffectAlgorithms from '../../public/tracker/effect-algorithms.js';
import TrackerPatternProcessor from '../../public/tracker/tracker-pattern-processor.js';

const SAMPLE_RATE = 48000;
const CHANNEL_COUNT = 3;
const NOTE_OFF = { name: 1, octave: 0 };
const A4 = { name: 11, octave: 4 };
const CHIP_EFFECT = 'E'.charCodeAt(0);
const VOLUME_SLIDE = 8;
const SLIDE_UP = 1;

const CARRIER = { detune: 0, mult: 1, level: 0, keyScale: 0, ar: 31, dr: 0, sr: 0, sl: 0, rr: 15 };
const MODULATOR = { ...CARRIER, level: 127 };
const SINE = { algorithm: 0, feedback: 0, operators: [MODULATOR, MODULATOR, MODULATOR, CARRIER] };
const LEVELS = { ...SINE, operators: [10, 20, 30, 40].map((level) => ({ ...CARRIER, level })) };

let wasm;
beforeAll(async () => {
	const file = path.join(process.cwd(), 'public/ymfm/ymfm.wasm');
	const { instance } = await WebAssembly.instantiate(readFileSync(file), ymfmWasmImports());
	wasm = instance.exports;
});

function createPlayer(instruments, engineOptions = {}) {
	const state = new OpnState();
	if (engineOptions.clockRate) state.setClockRate(engineOptions.clockRate);
	const registerState = new OpnRegisterState();
	const engine = new OpnSoundEngine(wasm, { sampleRate: SAMPLE_RATE, ...engineOptions });
	const processor = new TrackerPatternProcessor(state, new OpnAudioDriver(), {
		postMessage() {}
	});
	state.setTuningTable(Array.from({ length: 168 }, (_, note) => 1056 + 16 * (117 - note)));
	state.setInstruments(
		instruments.map(({ macros, ...opn }, index) => ({ id: index + 1, opn, macros }))
	);
	return {
		engine,
		play(rows, ticks) {
			const channels = Array.from({ length: CHANNEL_COUNT }, (_, channel) => ({
				rows: [{ note: { name: 0, octave: 0 }, effects: [null], ...rows[channel] }]
			}));
			processor.parsePatternRow({ length: 1, patternRows: [{}], channels }, 0, registerState);
			const output = [];
			for (let tick = 0; tick < ticks; tick++) {
				processor.processTrackerTick(registerState);
				engine.apply(registerState);
				for (let i = 0; i < SAMPLE_RATE / 50; i++) output.push(engine.generate());
			}
			return output;
		}
	};
}

const note = (extra = {}) => ({ note: A4, instrument: 1, volume: 127, ...extra });
const chipEffect = (delay, parameter) => ({
	effects: [{ effect: CHIP_EFFECT, delay, parameter }]
});
const rms = (samples) =>
	Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
const levelsOf = (player) =>
	[0x40, 0x48, 0x44, 0x4c].map((register) => player.engine.getRegisters()[register]);

function recordWrites() {
	const writes = [];
	const writer = new OpnRegisterWriter((register, value) => writes.push([register, value]));
	return { writer, take: () => writes.splice(0) };
}

describe('OPN playback', () => {
	it.each([3_500_000, 3_993_600])('plays A4 at 440 Hz on a %i Hz chip', (clockRate) => {
		const samples = createPlayer([SINE], { clockRate }).play([note()], 50).slice(4800);
		const crossings = samples.filter((s, i) => i > 0 && samples[i - 1] < 0 && s >= 0).length;
		expect(crossings / (samples.length / SAMPLE_RATE)).toBeCloseTo(440, -0.5);
	});

	it('goes silent after key off', () => {
		const player = createPlayer([SINE]);
		player.play([note()], 10);
		player.play([{ note: NOTE_OFF }], 25);
		expect(rms(player.play([], 10))).toBeLessThan(0.001);
	});

	it('keeps a locked block while a table and a slide move the pitch', () => {
		const macros = { toneAdd: { values: [0, -192, -384, 192], loop: 0 } };
		const blocksOf = (block) => {
			const player = createPlayer([{ ...SINE, block, macros }]);
			const slide = { effects: [{ effect: SLIDE_UP, delay: 1, parameter: 20 }] };
			return [note(slide), {}, {}, {}].map((row) => {
				player.play([row], 1);
				return player.engine.getRegisters()[0xa4] >> 3;
			});
		};
		expect(blocksOf(7)).toEqual([7, 7, 7, 7]);
		expect(new Set(blocksOf(null)).size).toBeGreaterThan(2);
		expect(blocksOf(undefined)).toEqual(blocksOf(null));
	});

	it('separates the three voices and keeps their sum', () => {
		const together = createPlayer([SINE]);
		const apart = createPlayer([SINE], { separateVoices: true });
		const rows = [note(), {}, note({ note: { name: 2, octave: 5 } })];
		const mixed = together.play(rows, 5);
		const summed = apart.play(rows, 5);
		mixed.forEach((sample, index) => expect(summed[index]).toBeCloseTo(sample, 5));
		expect(apart.engine.exportVoices[1]).toBeCloseTo(0, 6);
	});

	it('applies the volume to the carriers of the algorithm only', () => {
		const player = createPlayer([{ ...LEVELS, algorithm: 4 }]);
		player.play([note({ volume: 107 })], 1);
		expect(levelsOf(player)).toEqual([10, 40, 30, 60]);
		player.play([chipEffect(1, 7)], 1);
		expect(levelsOf(player)).toEqual([30, 40, 50, 60]);
		player.play([chipEffect(1, 0)], 1);
		expect(levelsOf(player)).toEqual([10, 20, 30, 60]);
	});

	it('changes the volume of a released note right away', () => {
		const player = createPlayer([SINE]);
		player.play([note()], 2);
		player.play([{ note: NOTE_OFF }], 1);
		expect(levelsOf(player).at(-1)).toBe(0);
		player.play([{ volume: 100 }], 1);
		expect(levelsOf(player).at(-1)).toBe(27);
	});

	it('keeps a cut note silent when it is released', () => {
		const player = createPlayer([SINE]);
		const cut = { effect: EffectAlgorithms.ON_OFF, delay: 0, parameter: 0x1f };
		player.play([note({ effects: [cut] })], 3);
		expect(levelsOf(player).at(-1)).toBe(127);
		player.play([{ note: NOTE_OFF }], 1);
		expect(levelsOf(player).at(-1)).toBe(127);
	});

	it('slides the volume over the whole range', () => {
		const player = createPlayer([SINE]);
		const slide = { effects: [{ effect: VOLUME_SLIDE, delay: 1, parameter: 0x0f }] };
		player.play([note(slide)], 3);
		expect(levelsOf(player)[3]).toBeGreaterThan(15);
	});

	it('reaches operators from macros and effects, with effects on top', () => {
		const macros = {
			operator2Attack: { values: [-1, 5], loop: 1 },
			operator1Detune: { values: [0], loop: 0 },
			operator4SsgEg: { values: [3], loop: 0 }
		};
		const player = createPlayer([{ ...SINE, macros }]);
		player.play([note()], 1);
		expect(player.engine.getRegisters()[0x58]).toBe(31);
		expect(player.engine.getRegisters()[0x30]).toBe(0x71);
		expect(player.engine.getRegisters()[0x9c]).toBe(0x0a);
		player.play([], 1);
		expect(player.engine.getRegisters()[0x58]).toBe(5);
		player.play([chipEffect(9, 0x51)], 1);
		expect(player.engine.getRegisters()[0x58]).toBe(0x11);
		player.play([chipEffect(9, 0xe0)], 1);
		expect(player.engine.getRegisters()[0x58]).toBe(5);
	});

	it('brightens the modulators and leaves the carriers alone', () => {
		const macros = { brightness: { values: [8], loop: 0 } };
		const player = createPlayer([{ ...LEVELS, macros }]);
		player.play([note()], 1);
		expect(levelsOf(player)).toEqual([2, 12, 22, 40]);
	});

	it('lets the first active virtual channel play', () => {
		const mixer = new OpnVirtualChannelMixer();
		mixer.configure({ 0: 2 }, CHANNEL_COUNT, {});
		const state = new OpnRegisterState(4);
		state.channels[1].key = true;
		state.channels[1].fnum = 617;
		expect(mixer.resolve(state, null).channels[0].fnum).toBe(617);
	});

	it('restarts FM 3 at the rate of the CSM note', () => {
		const { engine } = createPlayer([SINE]);
		const extended = new OpnRegisterState().channels[2];
		const sine = { key: true, keyId: 1, fnum: 1389, block: 4, attenuation: 0 };
		Object.assign(extended, sine, {
			csmSource: { ...extended, ...sine, timerPitch: { fnum: 1389, block: 2 } }
		});
		extended.voice = [0, 1, 2, 3].flatMap((operator) => [
			1,
			operator < 3 ? 127 : 0,
			31,
			0,
			0,
			15,
			0
		]);
		extended.voice.push(0);
		const state = new OpnRegisterState();
		state.channels[2] = extended;
		engine.apply(state);
		const samples = Array.from({ length: SAMPLE_RATE }, () => engine.generate());
		const period = SAMPLE_RATE / (((1389 * 4) / 2 ** 21) * (3_500_000 / 72));
		const loud = samples.slice(4800, 9600);
		const repeated = samples.slice(4800 + Math.round(period), 9600 + Math.round(period));
		expect(rms(loud)).toBeGreaterThan(0.01);
		expect(rms(loud.map((sample, i) => sample - repeated[i]))).toBeLessThan(rms(loud) * 0.15);
	});
});

describe('OPN register writer', () => {
	const channelsWith = (channel) => {
		const state = new OpnRegisterState();
		Object.assign(state.channels[1], { key: true, keyId: 1, fnum: 617, block: 4 }, channel);
		return state;
	};

	it('writes the voice, then the pitch with its high byte first, then the key', () => {
		const { writer, take } = recordWrites();
		expect(writer.apply(channelsWith())).toBe(false);
		const writes = take();
		expect(writes.slice(-3)).toEqual([
			[0xa5, 0x22],
			[0xa1, 0x69],
			[0x28, 0xf1]
		]);
		expect(writes).toHaveLength(32);
	});

	it('writes both pitch bytes again when only the low one changed', () => {
		const { writer, take } = recordWrites();
		writer.apply(channelsWith());
		take();
		writer.apply(channelsWith({ fnum: 618 }));
		expect(take()).toEqual([
			[0xa5, 0x22],
			[0xa1, 0x6a]
		]);
	});

	it('releases a repeated note and waits for the chip before the next key on', () => {
		const { writer, take } = recordWrites();
		writer.apply(channelsWith());
		take();
		const repeated = channelsWith({ keyId: 2 });
		expect(writer.apply(repeated)).toBe(true);
		expect(take()).toEqual([[0x28, 0x01]]);
		writer.clocked();
		expect(writer.apply(repeated)).toBe(false);
		expect(take()).toEqual([[0x28, 0xf1]]);
	});

	it('keys only the enabled operators', () => {
		const { writer, take } = recordWrites();
		writer.apply(channelsWith({ operators: 0b1001 }));
		expect(take().at(-1)).toEqual([0x28, 0x91]);
	});

	it('leaves channels that never played untouched', () => {
		const { writer, take } = recordWrites();
		writer.apply(new OpnRegisterState());
		expect(take()).toEqual([]);
	});
});
