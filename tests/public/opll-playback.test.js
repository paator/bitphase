import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import OpllAudioDriver, { opllAttenuation } from '../../public/opll/opll-audio-driver.js';
import { OpllSoundEngine } from '../../public/opll/opll-engine.js';
import OpllRegisterState from '../../public/opll/opll-register-state.js';
import OpllState from '../../public/opll/opll-state.js';
import { ymfmWasmImports } from '../../public/ymfm/ymfm-wasm-imports.js';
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
	const { instance } = await WebAssembly.instantiate(readFileSync(file), ymfmWasmImports());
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
		state,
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

	it('replaces every part of both operators per step', () => {
		const step = (value) => ({ values: [-1, value, -1], loop: 2 });
		const operator = (name) => ({
			[`${name}Multiplier`]: step(5),
			[`${name}KeyRate`]: step(1),
			[`${name}Hold`]: step(1),
			[`${name}Vibrato`]: step(0),
			[`${name}Tremolo`]: step(1),
			[`${name}KeyScale`]: step(2),
			[`${name}HalfSine`]: step(1),
			[`${name}Attack`]: step(9),
			[`${name}Decay`]: step(3),
			[`${name}Sustain`]: step(12),
			[`${name}Release`]: step(6)
		});
		const macros = { ...operator('modulator'), ...operator('carrier') };
		const player = createPlayer([{ ...SINE, macros }]);
		const plain = createPlayer([SINE]);
		const voice = (from) => from.engine.getRegisters().slice(0, 8);
		player.play([note()], 1);
		plain.play([note()], 1);
		expect(voice(player)).toEqual(voice(plain));
		player.play([], 1);
		const { level, feedback } = SINE.voice;
		expect(voice(player)).toEqual([
			0xb5,
			0xb5,
			0x80 | level,
			0x98 | (feedback ?? 0),
			0x93,
			0x93,
			0xc6,
			0xc6
		]);
		player.play([], 1);
		expect(voice(player)).toEqual(voice(plain));
	});

	describe('custom voice effects', () => {
		const withEffects = (...effects) => ({
			effects: effects.map(([delay, parameter, tableIndex]) => ({
				effect: CHIP_EFFECT,
				delay,
				parameter,
				tableIndex
			}))
		});
		const voice = (player) => player.engine.getRegisters().slice(0, 8);

		it('sets feedback until E508', () => {
			const player = createPlayer([{ ...SINE, voice: { ...SINE.voice, feedback: 2 } }]);
			const seen = [5, 0, 8].map((parameter) => {
				player.play([note(1, withEffects([5, parameter]))], 1);
				return voice(player)[3] & 7;
			});
			expect(seen).toEqual([5, 0, 2]);
		});

		it.each([
			['multiplier', 6, 5, 0, 0, 15],
			['attack', 7, 9, 4, 4, 15],
			['decay', 8, 3, 4, 0, 15],
			['sustain level', 9, 12, 6, 4, 15],
			['release', 10, 6, 6, 0, 15],
			['hold', 11, 0, 0, 5, 1],
			['key rate', 12, 1, 0, 4, 1],
			['key scale', 13, 2, 2, 6, 3],
			['tremolo', 14, 1, 0, 7, 1],
			['vibrato', 15, 1, 0, 6, 1]
		])('sets %s per operator on a held note', (_name, code, value, byte, shift, max) => {
			const player = createPlayer([SINE]);
			const read = () =>
				[0, 1].map((operator) => (voice(player)[byte + operator] >> shift) & max);
			player.play([note()], 1);
			const plain = voice(player);
			const [modulator, carrier] = read();
			player.play([withEffects([code, 0x10 | value])], 1);
			expect(read()).toEqual([value, carrier]);
			player.play([withEffects([code, 0x30])], 1);
			expect(voice(player)).toEqual(plain);
			player.play([withEffects([code, 0x20 | value])], 1);
			expect(read()).toEqual([modulator, value]);
			player.play([withEffects([code, value])], 1);
			expect(read()).toEqual([value, value]);
			player.play([withEffects([code, 0x30])], 1);
			expect(voice(player)).toEqual(plain);
		});

		it('switches half sine through E5 without touching feedback', () => {
			const player = createPlayer([{ ...SINE, voice: { ...SINE.voice, feedback: 2 } }]);
			player.play([note(1, withEffects([5, 0x05]))], 1);
			const seen = [0x11, 0x21, 0x10, 0x30, 0x41, 0x40, 0x08].map((parameter) => {
				player.play([withEffects([5, parameter])], 1);
				return voice(player)[3];
			});
			expect(seen).toEqual([0x0d, 0x1d, 0x15, 0x05, 0x1d, 0x05, 0x02]);
		});

		it('wins over macros and steps a table', () => {
			const macros = { modulatorMultiplier: { values: [4], loop: 0 } };
			const player = createPlayer([{ ...SINE, macros }]);
			player.state.setTables([{ id: 0, rows: [0x12, 0x23, 0x30], loop: 0 }]);
			const seen = [[note(1, withEffects([6, 0, 0]))], [], []].map((rows) => {
				player.play(rows, 1);
				return voice(player)
					.slice(0, 2)
					.map((byte) => byte & 15);
			});
			expect(seen).toEqual([
				[2, 1],
				[2, 3],
				[4, 1]
			]);
		});

		it('leaves built-in patches alone', () => {
			const player = createPlayer([{ patch: 3 }]);
			player.play([note(1, withEffects([5, 7], [6, 5]))], 1);
			expect(voice(player)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
		});
	});

	it('slides the volume like the other chips, until the next note', () => {
		const macros = {
			volume: { values: [12], loop: 0 },
			amplitudeSlide: { values: [0, -1, -1, 1, 0], loop: 4 }
		};
		const player = createPlayer([{ ...SINE, macros }]);
		const level = () => 15 - (player.engine.getRegisters()[0x30] & 15);
		const levels = [[note()], [], [], [], [], [note()]].map((rows) => {
			player.play(rows, 1);
			return level();
		});
		expect(levels).toEqual([12, 11, 10, 11, 11, 12]);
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

	it('keeps the hi-hat the same after any bass drum pitch', () => {
		const hiHatAfter = (bassDrum) => {
			const player = createPlayer([{ patch: 8, drumPitch: 'note' }, { patch: 8 }], true);
			player.play([, , , , , , note(1, { note: bassDrum })], 5);
			player.play([, , , , , , { note: NOTE_OFF }], 50);
			return rms(player.play([, , , , , , , , , , note(2)], 5));
		};
		expect(hiHatAfter({ name: 2, octave: 2 })).toBeCloseTo(hiHatAfter(A4), 6);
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

	describe('drums patch with nine FM channels', () => {
		const DRUMS = { patch: 16 };
		const TUNED_DRUMS = { patch: 16, drumPitch: 'note' };
		const drum = (semitone, instrument = 1, extra = {}) =>
			note(instrument, { note: { name: 2 + semitone, octave: 4 }, ...extra });
		const on = (channel, value) => Object.assign([], { [channel]: value });
		const keyed = (registers, channel) => (registers[0x20 + channel] & 0x10) !== 0;

		it('picks the drum by the note on FM 7-9', () => {
			const bits = [0x10, 0x08, 0x04, 0x02, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01];
			for (const [semitone, bit] of bits.entries()) {
				for (const channel of [6, 7, 8]) {
					const player = createPlayer([DRUMS]);
					const samples = player.play(on(channel, drum(semitone)), 5);
					expect(player.engine.getRegisters()[RHYTHM]).toBe(0x20 | bit);
					expect(rms(samples)).toBeGreaterThan(0.005);
				}
			}
		});

		it('sounds like the drum channels', () => {
			const multiplexed = createPlayer([DRUMS]).play(on(6, drum(0)), 5);
			const dedicated = createPlayer([DRUMS], true).play(on(6, drum(0)), 5);
			expect(rms(multiplexed)).toBeCloseTo(rms(dedicated), 3);
		});

		it('tunes and levels only the drum that the note plays', () => {
			const player = createPlayer([DRUMS, TUNED_DRUMS]);
			player.play(on(6, drum(0)), 1);
			const before = player.engine.getRegisters();
			expect([before[0x16], before[0x17], before[0x18]]).toEqual([0x20, 0x50, 0xc0]);
			player.play(on(6, drum(1, 2, { volume: 10 })), 1);
			const after = player.engine.getRegisters();
			expect(after[0x17]).not.toBe(0x50);
			expect(after[0x37] & 15).toBe(5);
			for (const register of [0x16, 0x26, 0x36, 0x18, 0x28, 0x38]) {
				expect(after[register]).toBe(before[register]);
			}
		});

		it('leaves drum mode for any other note on channels 7-9, and comes back', () => {
			const player = createPlayer([DRUMS, { patch: 8 }]);
			const registers = () => player.engine.getRegisters();
			player.play(on(6, drum(0)), 2);
			player.play(on(5, note(2)), 2);
			expect(registers()[RHYTHM]).toBe(0x30);
			expect(keyed(registers(), 5)).toBe(true);
			const melody = player.play(on(7, note(2)), 5);
			expect(registers()[RHYTHM]).toBe(0);
			expect(keyed(registers(), 6)).toBe(false);
			expect(keyed(registers(), 7)).toBe(true);
			expect(rms(melody)).toBeGreaterThan(0.01);
			player.play(on(6, drum(1)), 2);
			expect(registers()[RHYTHM]).toBe(0x28);
			expect(keyed(registers(), 7)).toBe(false);
			player.play(on(8, note(2)), 2);
			expect(keyed(registers(), 7)).toBe(false);
			expect(keyed(registers(), 8)).toBe(true);
		});

		it('plays drums of several channels together and hits a repeated drum again', () => {
			const player = createPlayer([DRUMS]);
			const first = player.play([, , , , , , drum(0), drum(3), drum(4)], 25);
			expect(player.engine.getRegisters()[RHYTHM]).toBe(0x33);
			const again = player.play(on(6, drum(0)), 25);
			expect(rms(again.slice(0, 4800))).toBeGreaterThan(rms(first.slice(-4800)) * 2);
		});

		it.each([false, true])(
			'plays the custom voice of the chip on FM 1-6, with drum channels: %s',
			(drumMode) => {
				const player = createPlayer([DRUMS, SINE], drumMode);
				const rhythm = drumMode ? 0x20 : 0;
				expect(rms(player.play(on(0, drum(0)), 5))).toBeLessThan(0.0005);
				expect(player.engine.getRegisters()[RHYTHM]).toBe(rhythm);
				player.play([{ note: NOTE_OFF }, note(2)], 2);
				const voice = player.engine.getRegisters().slice(0, 8);
				player.play([, { note: NOTE_OFF }], 50);
				expect(rms(player.play(on(0, drum(0)), 5))).toBeGreaterThan(0.01);
				const registers = player.engine.getRegisters();
				expect(registers.slice(0, 8)).toEqual(voice);
				expect(registers[RHYTHM]).toBe(rhythm);
				expect(registers[0x30]).toBe(0);
			}
		);
	});

	describe('drum mode switch', () => {
		const BASS_DRUM = 6;
		const SNARE = 7;
		const HI_HAT = 10;
		const drumsOff = { effects: [{ effect: CHIP_EFFECT, delay: 4, parameter: 0 }] };
		const drumsOn = { effects: [{ effect: CHIP_EFFECT, delay: 4, parameter: 1 }] };
		const on = (rows) => Object.assign([], rows);
		const keyed = (player, channel) =>
			(player.engine.getRegisters()[0x20 + channel] & 0x10) !== 0;
		const rhythm = (player) => player.engine.getRegisters()[RHYTHM];

		it('plays FM 7-9 on the drum channels after E400, from any channel', () => {
			const player = createPlayer([{ patch: 8 }], true);
			const fm = player.play(on({ 0: drumsOff, [SNARE]: note(), [HI_HAT]: note() }), 25);
			expect(rhythm(player)).toBe(0);
			expect([6, 7, 8].map((channel) => keyed(player, channel))).toEqual([
				false,
				true,
				false
			]);
			expect(player.engine.getRegisters()[0x37] >> 4).toBe(8);
			const alone = createPlayer([{ patch: 8 }]).play(on({ [SNARE]: note() }), 25);
			expect(rms(fm)).toBeCloseTo(rms(alone), 3);
		});

		it('brings the drums back with E401 and ends the FM notes', () => {
			const player = createPlayer([{ patch: 8 }], true);
			player.play(on({ 0: drumsOff, [SNARE]: note(), [HI_HAT]: note() }), 5);
			player.play(on({ 0: drumsOn, [BASS_DRUM]: note() }), 2);
			expect(rhythm(player)).toBe(0x30);
			const registers = player.engine.getRegisters();
			expect([registers[0x17], registers[0x27]]).toEqual([0x50, 0x05]);
			const fresh = createPlayer([{ patch: 8 }], true);
			const again = player.play(on({ [SNARE]: note() }), 5);
			expect(rhythm(player)).toBe(0x38);
			expect(rms(again)).toBeGreaterThan(rms(fresh.play(on({ [SNARE]: note() }), 5)) * 0.8);
		});

		it('starts a held drum again as an FM note, but not a released one', () => {
			const player = createPlayer([{ patch: 8 }], true);
			player.play(on({ [BASS_DRUM]: note(), [SNARE]: note() }), 5);
			player.play(on({ [SNARE]: { note: NOTE_OFF } }), 5);
			player.play(on({ 3: drumsOff }), 5);
			expect(rhythm(player)).toBe(0);
			expect(keyed(player, BASS_DRUM)).toBe(true);
			expect(keyed(player, SNARE)).toBe(false);
		});

		it('does nothing in a song with nine FM channels', () => {
			const player = createPlayer([{ patch: 8 }]);
			player.play(on({ 0: drumsOff, 7: note() }), 5);
			player.play(on({ 0: drumsOn }), 5);
			expect(rhythm(player)).toBe(0);
			expect(keyed(player, 7)).toBe(true);
		});
	});
});
