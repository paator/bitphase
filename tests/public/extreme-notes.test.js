import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import AYAudioDriver from '../../public/ay/ay-audio-driver.js';
import AYChipRegisterState from '../../public/ay/ay-chip-register-state.js';
import { AYUMI_STRUCT_LEFT_OFFSET } from '../../public/ay/ayumi-constants.js';
import AyumiState from '../../public/ay/ayumi-state.js';
import { createNesApuEngine } from '../../public/nes/nes-apu-engine.js';
import NesAudioDriver from '../../public/nes/nes-audio-driver.js';
import NesChipRegisterState from '../../public/nes/nes-chip-register-state.js';
import NesState from '../../public/nes/nes-state.js';
import OpllAudioDriver from '../../public/opll/opll-audio-driver.js';
import OpllRegisterState from '../../public/opll/opll-register-state.js';
import OpllState from '../../public/opll/opll-state.js';
import SaaAudioDriver from '../../public/saa/saa-audio-driver.js';
import SaaRegisterState from '../../public/saa/saa-register-state.js';
import SaaState from '../../public/saa/saa-state.js';
import EffectAlgorithms from '../../public/tracker/effect-algorithms.js';
import TrackerPatternProcessor from '../../public/tracker/tracker-pattern-processor.js';

const LOWEST = { name: 15, octave: 0 };
const HIGHEST = { name: 16, octave: 0 };
const EMPTY = { name: 0, octave: 0 };
const C4 = { name: 2, octave: 4 };
const PULSE = 0;
const TRIANGLE = 2;
const NOISE = 3;
const SAMPLE_RATE = 44100;
const SETTLING_SAMPLES = 4000;

const tuningTable = Array.from({ length: 168 }, (_, note) => 2000 - note * 10);

const chips = {
	ay: [AyumiState, AYAudioDriver, AYChipRegisterState],
	nes: [NesState, NesAudioDriver, NesChipRegisterState],
	saa: [SaaState, SaaAudioDriver, SaaRegisterState],
	opll: [OpllState, OpllAudioDriver, OpllRegisterState]
};

function createPlayer(chip, macros = {}) {
	const [State, Driver, RegisterState] = chips[chip];
	const state = new State();
	const channelCount = state.channelBaseNotes.length;
	const registers = new RegisterState(channelCount);
	const processor = new TrackerPatternProcessor(state, new Driver(channelCount), {
		postMessage() {}
	});
	state.setTuningTable(tuningTable);
	state.setInstruments([
		{
			id: 1,
			opll: { patch: 3 },
			macros: {
				tone: { values: [true], loop: 0 },
				volume: { values: [15], loop: 0 },
				volumeOrRate: { values: [15], loop: 0 },
				...macros
			}
		}
	]);
	return {
		state,
		registers,
		play(note, { effects = [null], ticks = 1, channel = 0, table = 0 } = {}) {
			const channels = Array.from({ length: channelCount }, (_, index) => ({
				rows: [
					index === channel
						? { note, instrument: 1, volume: 15, table, effects }
						: { note: EMPTY, effects: [null] }
				]
			}));
			processor.parsePatternRow({ length: 1, patternRows: [{}], channels }, 0, registers);
			for (let tick = 0; tick < ticks; tick++) processor.processTrackerTick(registers);
			return registers.channels[channel];
		}
	};
}

async function loadWasm(file) {
	const binary = readFileSync(path.join(process.cwd(), 'public', file));
	const { instance } = await WebAssembly.instantiate(binary, {
		env: { emscripten_notify_memory_growth: () => {} }
	});
	return instance.exports;
}

function loudnessOf(nextSample) {
	for (let sample = 0; sample < SETTLING_SAMPLES; sample++) nextSample();
	const samples = Array.from({ length: 8000 }, nextSample);
	const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length;
	return Math.sqrt(samples.reduce((sum, value) => sum + (value - mean) ** 2, 0) / samples.length);
}

const effect = (type, parameter, delay = 1) => ({ effect: type, delay, parameter });

describe('lowest and highest notes', () => {
	it('reach the ends of the AY tone period', () => {
		expect(createPlayer('ay').play(LOWEST).tone).toBe(4095);
		expect(createPlayer('ay').play(HIGHEST).tone).toBe(1);
	});

	it('reach the ends of what the NES channels can sound', () => {
		for (const [channel, highest] of [
			[PULSE, 9],
			[TRIANGLE, 1]
		]) {
			expect(createPlayer('nes').play(LOWEST, { channel })).toMatchObject({
				enabled: true,
				period: 2048
			});
			expect(createPlayer('nes').play(HIGHEST, { channel })).toMatchObject({
				enabled: true,
				period: highest
			});
		}
		expect(createPlayer('nes').play(LOWEST, { channel: NOISE }).noisePeriod).toBe(15);
		expect(createPlayer('nes').play(HIGHEST, { channel: NOISE }).noisePeriod).toBe(0);
	});

	it('reach the ends of the SAA octave and frequency registers', () => {
		expect(createPlayer('saa').play(LOWEST)).toMatchObject({ octave: 0, freq: 0 });
		expect(createPlayer('saa').play(HIGHEST)).toMatchObject({ octave: 7, freq: 255 });
	});

	it.each([3_579_545, 4_000_000])('reach the ends of the OPLL F-number at %i Hz', (clock) => {
		const player = createPlayer('opll');
		player.state.setClockRate(clock);
		expect(player.play(LOWEST)).toMatchObject({ key: true, fnum: 0, block: 0 });
		expect(player.play(HIGHEST)).toMatchObject({ key: true, fnum: 511, block: 7 });
	});

	it.each(Object.keys(chips))('step through a table on %s', (chip) => {
		const { state, play } = createPlayer(chip);
		const last = tuningTable.length - 1;
		const notesOf = (note, rows) => {
			state.setTables([{ id: 0, rows, loop: 0 }]);
			return rows.map((_, tick) => {
				play(tick === 0 ? note : EMPTY, { table: tick === 0 ? 1 : 0 });
				return state.channelCurrentNotes[0];
			});
		};
		expect(notesOf(LOWEST, [0, 1, 12, -1])).toEqual([-2, 0, 11, -2]);
		expect(notesOf(HIGHEST, [0, -1, -12, 1])).toEqual([-3, last, last - 11, -3]);
		expect(notesOf(C4, [-200, 200])).toEqual([0, last]);
	});

	it.each(Object.keys(chips))('step through an arpeggio on %s', (chip) => {
		const { state, play } = createPlayer(chip);
		const last = tuningTable.length - 1;
		const notesOf = (note, slots = {}) => {
			const effects = [{ ...effect(EffectAlgorithms.ARPEGGIO, 0x37), ...slots }];
			return [0, 1, 2].map((tick) => {
				play(tick === 0 ? note : EMPTY, tick === 0 ? { effects } : {});
				return state.channelCurrentNotes[0];
			});
		};
		expect(notesOf(LOWEST)).toEqual([-2, 2, 6]);
		expect(notesOf(HIGHEST)).toEqual([-3, -3, -3]);
		state.setTables([{ id: 0, rows: [0, -3, -7], loop: 0 }]);
		expect(notesOf(HIGHEST, { tableIndex: 0 })).toEqual([-3, last - 2, last - 6]);
	});

	it.each(Object.keys(chips))('start and end a portamento on %s', (chip) => {
		const { state, play } = createPlayer(chip);
		const glide = { effects: [effect(EffectAlgorithms.PORTAMENTO, 0xff)], ticks: 40 };
		play(LOWEST);
		play(C4, { ...glide, ticks: 1 });
		expect(state.channelToneSliding[0]).toBe(-255);
		play(EMPTY, { ticks: 40 });
		expect(state.channelCurrentNotes[0]).toBe((C4.octave - state.lowestOctave) * 12);
		play(LOWEST, glide);
		expect(state.channelCurrentNotes[0]).toBe(-2);
		play(HIGHEST, glide);
		expect(state.channelCurrentNotes[0]).toBe(-3);
	});

	it('do not wrap around the AY tone period', () => {
		const down = createPlayer('ay', { toneAdd: { values: [5], loop: 0 } });
		expect(down.play(LOWEST).tone).toBe(4095);
		const up = createPlayer('ay', { toneAdd: { values: [-5], loop: 0 } });
		expect(up.play(HIGHEST).tone).toBe(1);
		expect(
			createPlayer('ay').play(LOWEST, { effects: [effect(EffectAlgorithms.DETUNE, 0x90)] })
				.tone
		).toBe(4095);
	});

	it('slide away from the end of the range', () => {
		const slide = { effects: [effect(EffectAlgorithms.SLIDE_DOWN, 0x10)], ticks: 3 };
		expect(createPlayer('ay').play(LOWEST, slide).tone).toBe(4095 - 0x20);
	});

	it('follow the hardware channel of a NES virtual channel', () => {
		const { state, play } = createPlayer('nes');
		state.setHardwareChannelResolver((channel) => Math.max(0, channel - 1));
		expect(play(HIGHEST, { channel: 3 }).noisePeriod).toBe(0);
		expect(state.tuningLimitsOf(2).highest).toBe(9);
		expect(state.tuningLimitsOf(3).highest).toBe(1);
	});

	it('give the NES pulse its highest pitch that still sounds', async () => {
		const wasm = await loadWasm('nes/nes_apu.wasm');
		const render = (note, period) => {
			const { registers, play } = createPlayer('nes');
			play(note).period = period ?? registers.channels[PULSE].period;
			const { engine } = createNesApuEngine(wasm);
			engine.applyRegisterState(registers);
			return { engine, loudness: loudnessOf(() => engine.process(SAMPLE_RATE).left) };
		};
		expect(render(LOWEST).loudness).toBeGreaterThan(0.1);
		const highest = render(HIGHEST);
		expect(highest.loudness).toBeGreaterThan(0.1);
		expect(highest.engine.getApuRegisters()[2]).toBe(8);
		expect(render(HIGHEST, 8).loudness).toBeCloseTo(0);
	});

	it('run the NES triangle above hearing without audible aliasing', async () => {
		const { registers, play } = createPlayer('nes');
		play(HIGHEST, { channel: TRIANGLE });
		const { engine } = createNesApuEngine(await loadWasm('nes/nes_apu.wasm'));
		engine.applyRegisterState(registers);
		const levels = new Set();
		const loudness = loudnessOf(() => {
			const { left } = engine.process(SAMPLE_RATE);
			levels.add(engine.getChannelRawOut(TRIANGLE));
			return left;
		});
		expect(levels.size).toBeGreaterThan(1);
		expect(loudness).toBeLessThan(0.001);
	});

	it('halve the AY envelope level with the highest note', async () => {
		const wasm = await loadWasm('ay/ayumi.wasm');
		const { tone } = createPlayer('ay').play(HIGHEST);
		const envelopeLoudness = (toneOff) => {
			const chip = wasm.malloc(wasm.ayumi_struct_size());
			wasm.ayumi_configure(chip, 0, 1773400, SAMPLE_RATE);
			wasm.ayumi_set_pan(chip, 0, 0.5, 0);
			wasm.ayumi_set_mixer(chip, 0, toneOff, 1, 1);
			wasm.ayumi_set_tone(chip, 0, tone);
			wasm.ayumi_set_envelope(chip, 8);
			wasm.ayumi_set_envelope_shape(chip, 14);
			return loudnessOf(() => {
				wasm.ayumi_process(chip);
				return new DataView(wasm.memory.buffer).getFloat64(
					chip + AYUMI_STRUCT_LEFT_OFFSET,
					true
				);
			});
		};
		expect(envelopeLoudness(0) / envelopeLoudness(1)).toBeCloseTo(0.5, 2);
	});
});
