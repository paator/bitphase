import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import OpllAudioDriver, { opllAttenuation } from '../../public/opll/opll-audio-driver.js';
import { OpllSoundEngine } from '../../public/opll/opll-engine.js';
import OpllRegisterState from '../../public/opll/opll-register-state.js';
import OpllState from '../../public/opll/opll-state.js';
import { opllWasmImports } from '../../public/opll/opll-wasm-imports.js';
import TrackerPatternProcessor from '../../public/tracker/tracker-pattern-processor.js';

const SAMPLE_RATE = 48000;
const NOTE_OFF = { name: 1, octave: 0 };
const A4 = { name: 11, octave: 4 };
const RHYTHM = 0x0e;
const CHIP_EFFECT = 'E'.charCodeAt(0);

const SINE_OPERATOR = {
	am: false,
	vib: false,
	sustained: true,
	ksr: false,
	mult: 1,
	ksl: 0,
	halfSine: false,
	ar: 15,
	dr: 0,
	sl: 0,
	rr: 7
};
const SINE = {
	patch: 0,
	voice: { feedback: 0, level: 63, modulator: SINE_OPERATOR, carrier: SINE_OPERATOR }
};

let wasm;
beforeAll(async () => {
	const file = path.join(process.cwd(), 'public/ymfm/ymfm.wasm');
	const { instance } = await WebAssembly.instantiate(readFileSync(file), opllWasmImports());
	wasm = instance.exports;
});

function createPlayer(instruments, drumMode = false) {
	const channelCount = drumMode ? 11 : 9;
	const state = new OpllState(null, channelCount);
	const driver = new OpllAudioDriver();
	const registerState = new OpllRegisterState(channelCount);
	const engine = new OpllSoundEngine(wasm, { sampleRate: SAMPLE_RATE });
	const processor = new TrackerPatternProcessor(state, driver, { postMessage() {} });
	driver.setDrumMode(drumMode);
	engine.setDrumMode(drumMode);
	state.setTuningTable(Array.from({ length: 168 }, (_, note) => 1056 + 16 * (117 - note)));
	state.setInstruments(
		instruments.map(({ macros, ...opll }, index) => ({ id: index + 1, opll, macros }))
	);

	return {
		engine,
		play(rows, ticks) {
			const channels = Array.from({ length: channelCount }, (_, channel) => ({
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

const note = (instrument = 1, extra = {}) => ({ note: A4, instrument, volume: 15, ...extra });
const rms = (samples) =>
	Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);

describe('OPLL playback', () => {
	it('plays A4 at 440 Hz', () => {
		const samples = createPlayer([SINE]).play([note()], 50).slice(4800);
		const crossings = samples.filter((s, i) => i > 0 && samples[i - 1] < 0 && s >= 0).length;
		expect(crossings / (samples.length / SAMPLE_RATE)).toBeCloseTo(440, -0.5);
	});

	it('starts a repeated note again and fades after key off', () => {
		const player = createPlayer([{ patch: 3 }]);
		const first = player.play([note()], 25);
		const second = player.play([note()], 25);
		expect(rms(second.slice(0, 4800))).toBeGreaterThan(rms(first.slice(-4800)) * 1.2);
		player.play([{ note: NOTE_OFF }], 50);
		expect(rms(player.play([], 25))).toBeLessThan(0.001);
	});

	it('adds pattern and instrument volume in 3 dB steps', () => {
		expect(opllAttenuation(15, 15)).toBe(0);
		expect(opllAttenuation(12, 14)).toBe(4);
		expect(opllAttenuation(5, 5)).toBe(15);
		expect(opllAttenuation(0, 15)).toBe(15);
	});

	it('gives the one custom voice to the latest note, also when others hold theirs', () => {
		const bright = { ...SINE, voice: { ...SINE.voice, level: 5 } };
		const player = createPlayer([SINE, bright]);
		player.play([note(1)], 2);
		expect(player.engine.getRegisters()[2]).toBe(63);
		player.play([{}, note(2)], 2);
		expect(player.engine.getRegisters()[2]).toBe(5);
	});

	it('lets E1 replace the patch until E100', () => {
		const player = createPlayer([{ patch: 8 }]);
		const effect = (parameter) => ({ effects: [{ effect: CHIP_EFFECT, delay: 1, parameter }] });
		player.play([note(1, effect(5))], 1);
		expect(player.engine.getRegisters()[0x30] >> 4).toBe(5);
		player.play([effect(0)], 1);
		expect(player.engine.getRegisters()[0x30] >> 4).toBe(8);
	});

	it('steps feedback and modulator multiplier, and -1 keeps the instrument value', () => {
		const voice = { ...SINE.voice, feedback: 2 };
		const macros = {
			feedback: { values: [-1, 7, 0], loop: 0 },
			modulatorMultiplier: { values: [4, -1, 15], loop: 0 }
		};
		const player = createPlayer([{ ...SINE, voice, macros }]);
		const seen = [[note()], [], []].map((rows) => {
			player.play(rows, 1);
			const registers = player.engine.getRegisters();
			return [registers[3] & 7, registers[0] & 15];
		});
		expect(seen).toEqual([
			[2, 4],
			[7, 1],
			[0, 15]
		]);
		expect(player.engine.getRegisters()[0] >> 4).toBe(2);
	});

	it('switches long release per step with built-in patches, and E200 wins', () => {
		const macros = { sustain: { values: [false, true], loop: 1 } };
		const player = createPlayer([{ patch: 8, macros }]);
		const sustain = () => (player.engine.getRegisters()[0x20] & 0x20) !== 0;
		player.play([note()], 1);
		expect(sustain()).toBe(false);
		player.play([], 1);
		expect(sustain()).toBe(true);
		player.play([{ note: NOTE_OFF }], 1);
		expect(sustain()).toBe(true);
		player.play([note(1, { effects: [{ effect: CHIP_EFFECT, delay: 2, parameter: 0 }] })], 3);
		expect(sustain()).toBe(false);
	});

	it('halves the pitch for every octave down to -5', () => {
		const player = createPlayer([SINE]);
		const pitch = (octave) => {
			player.play([note(1, { note: { name: 11, octave } })], 1);
			const registers = player.engine.getRegisters();
			return (
				(registers[0x10] | ((registers[0x20] & 1) << 8)) * 2 ** ((registers[0x20] >> 1) & 7)
			);
		};
		const a0 = pitch(0);
		expect(a0).toBe(290);
		for (const octave of [-1, -2, -3, -4, -5]) {
			expect(Math.abs(pitch(octave) - a0 * 2 ** octave)).toBeLessThanOrEqual(0.5);
		}
	});

	it('plays every drum on its own channel', () => {
		for (const [index, bit] of [0x10, 0x08, 0x04, 0x02, 0x01].entries()) {
			const player = createPlayer([{ patch: 8 }], true);
			const rows = [];
			rows[6 + index] = note();
			const samples = player.play(rows, 5);
			expect(player.engine.getRegisters()[RHYTHM]).toBe(0x20 | bit);
			expect(rms(samples)).toBeGreaterThan(0.005);
		}
	});

	it('tunes drums to the note only when the instrument asks for it', () => {
		const pitchOf = (drumPitch) => {
			const player = createPlayer([{ patch: 8, drumPitch }], true);
			player.play([, , , , , , note()], 1);
			return player.engine.getRegisters()[0x16];
		};
		expect(pitchOf('fixed')).toBe(0x20);
		expect(pitchOf('note')).not.toBe(0x20);
	});
});
