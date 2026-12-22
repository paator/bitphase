import { describe, it, expect, beforeEach } from 'vitest';
import { describeAyEffect } from '@/lib/chips/ay/effects';
import { legacyInstruments } from '../helpers/instrument-fixtures.ts';
import AYAudioDriver from '../../public/ay/ay-audio-driver.js';
import AYChipRegisterState from '../../public/ay/ay-chip-register-state.js';
import AyumiState from '../../public/ay/ayumi-state.js';
import EffectAlgorithms from '../../public/tracker/effect-algorithms.js';

describe('AYAudioDriver', () => {
	describe('constructor', () => {
		it('initializes channelMixerState with all generators off', () => {
			const driver = new AYAudioDriver();
			expect(driver.channelMixerState).toHaveLength(3);
			for (let i = 0; i < 3; i++) {
				expect(driver.channelMixerState[i].tone).toBe(false);
				expect(driver.channelMixerState[i].noise).toBe(false);
				expect(driver.channelMixerState[i].envelope).toBe(false);
			}
		});
	});

	describe('calculateVolume', () => {
		let driver: InstanceType<typeof AYAudioDriver>;

		beforeEach(() => {
			driver = new AYAudioDriver();
		});

		it('returns 0 when channelMuted is true', () => {
			expect(driver.calculateVolume(15, 15, 0, false, false, true, false)).toBe(0);
		});

		it('clamps instrumentVolume + amplitudeSliding to 0-15', () => {
			const v = driver.calculateVolume(15, 20, 0, false, false, false, false);
			expect(v).toBeGreaterThanOrEqual(0);
			expect(v).toBeLessThanOrEqual(15);
		});

		it('uses PT3 volume table: patternVolume 15 and vol 15 gives max', () => {
			const v = driver.calculateVolume(15, 15, 0, false, false, false, false);
			expect(v).toBe(15);
		});

		it('patternVolume 0 and vol 0 gives 0', () => {
			const v = driver.calculateVolume(0, 0, 0, false, false, false, false);
			expect(v).toBe(0);
		});

		it('when envelope enabled and not disabled by on/off, sets bit 16', () => {
			const vNoEnv = driver.calculateVolume(15, 15, 0, false, false, false, false);
			const vEnv = driver.calculateVolume(15, 15, 0, true, true, false, false);
			expect(vEnv).toBe(vNoEnv | 16);
		});

		it('envelopeDisabledByOnOff prevents envelope bit', () => {
			const v = driver.calculateVolume(15, 15, 0, true, true, false, true);
			expect(v & 16).toBe(0);
		});
	});

	describe('resetInstrumentAccumulators', () => {
		it('zeros tone, noise, envelope accumulators and amplitude sliding for channel', () => {
			const driver = new AYAudioDriver();
			const state = {
				channelToneAccumulator: [0, 100, 0],
				channelNoiseAccumulator: [0, 50, 0],
				channelEnvelopeAccumulator: [0, 200, 0],
				channelAmplitudeSliding: [0, 5, 0],
				channelSlideStep: [0, 0, 0],
				channelPortamentoActive: [false, false, false],
				channelToneSliding: [0, 10, 0],
				channelVibratoSliding: [0, 3, 0]
			};
			driver.resetInstrumentAccumulators(state, 1);
			expect(state.channelToneAccumulator[1]).toBe(0);
			expect(state.channelNoiseAccumulator[1]).toBe(0);
			expect(state.channelEnvelopeAccumulator[1]).toBe(0);
			expect(state.channelAmplitudeSliding[1]).toBe(0);
			expect(state.channelToneSliding[1]).toBe(0);
			expect(state.channelVibratoSliding[1]).toBe(0);
		});

		it('does not zero tone sliding when slide or portamento is active', () => {
			const driver = new AYAudioDriver();
			const state = {
				channelToneAccumulator: [0],
				channelNoiseAccumulator: [0],
				channelEnvelopeAccumulator: [0],
				channelAmplitudeSliding: [0],
				channelSlideStep: [1],
				channelPortamentoActive: [false],
				channelToneSliding: [100],
				channelVibratoSliding: [0]
			};
			driver.resetInstrumentAccumulators(state, 0);
			expect(state.channelToneSliding[0]).toBe(100);
		});

		it('does not reset timer effect phase when slide or portamento is active', () => {
			const driver = new AYAudioDriver();
			const stateWithSlide = {
				channelToneAccumulator: [0],
				channelNoiseAccumulator: [0],
				channelEnvelopeAccumulator: [0],
				channelAmplitudeSliding: [0],
				channelSlideStep: [5],
				channelPortamentoActive: [false],
				channelToneSliding: [0],
				channelVibratoSliding: [0],
				channelTimerEffectReset: [false]
			};
			driver.resetInstrumentAccumulators(stateWithSlide, 0);
			expect(stateWithSlide.channelTimerEffectReset[0]).toBe(false);

			const stateWithPortamento = {
				channelToneAccumulator: [0],
				channelNoiseAccumulator: [0],
				channelEnvelopeAccumulator: [0],
				channelAmplitudeSliding: [0],
				channelSlideStep: [0],
				channelPortamentoActive: [true],
				channelToneSliding: [0],
				channelVibratoSliding: [0],
				channelTimerEffectReset: [false]
			};
			driver.resetInstrumentAccumulators(stateWithPortamento, 0);
			expect(stateWithPortamento.channelTimerEffectReset[0]).toBe(false);
		});

		it('resets timer effect phase on a normal new note', () => {
			const driver = new AYAudioDriver();
			const state = {
				channelToneAccumulator: [0],
				channelNoiseAccumulator: [0],
				channelEnvelopeAccumulator: [0],
				channelAmplitudeSliding: [0],
				channelSlideStep: [0],
				channelPortamentoActive: [false],
				channelToneSliding: [0],
				channelVibratoSliding: [0],
				channelTimerEffectReset: [false]
			};
			driver.resetInstrumentAccumulators(state, 0);
			expect(state.channelTimerEffectReset[0]).toBe(true);
		});

		it('preserves timer pwm sweep when requested', () => {
			const driver = new AYAudioDriver();
			const state = {
				channelToneAccumulator: [0],
				channelNoiseAccumulator: [0],
				channelEnvelopeAccumulator: [0],
				channelAmplitudeSliding: [0],
				channelTimerPwmSweep: [25],
				channelSlideStep: [0],
				channelPortamentoActive: [false],
				channelToneSliding: [0],
				channelVibratoSliding: [0]
			};
			driver.resetInstrumentAccumulators(state, 0, { preserveTimerPwmSweep: true });
			expect(state.channelTimerPwmSweep[0]).toBe(25);
		});

		it('does not reset timer pwm sweep on new note with portamento command', () => {
			const driver = new AYAudioDriver();
			const state = {
				channelMuted: [false],
				channelSoundEnabled: [true],
				channelInstruments: [0],
				instrumentIdToIndex: new Map([[1, 0]]),
				instruments: [{ rows: [{ tone: true, volume: 15 }] }],
				instrumentPositions: [0],
				currentTuningTable: Array.from({ length: 96 }, (_, i) => 1000 + i),
				channelTimerPwmSweep: [30],
				channelPortamentoActive: [true],
				channelToneAccumulator: [0],
				channelNoiseAccumulator: [0],
				channelEnvelopeAccumulator: [0],
				channelAmplitudeSliding: [0],
				channelSlideStep: [0],
				channelToneSliding: [0],
				channelVibratoSliding: [0]
			};
			const registerState = {
				channels: [{ tone: 0 }]
			};
			const row = {
				note: { name: 5, octave: 2 },
				instrument: 0,
				effects: [{ effect: EffectAlgorithms.PORTAMENTO, delay: 1, parameter: 5 }]
			};

			driver._processNote(state, 0, row, registerState);

			expect(state.channelTimerPwmSweep[0]).toBe(30);
		});

		it('does not retrigger sample playback on new note with portamento command', () => {
			const driver = new AYAudioDriver();
			const state = {
				channelMuted: [false],
				channelSoundEnabled: [true],
				channelInstruments: [0],
				instruments: [
					{
						sampleData: [0, 64, 128, 192],
						sampleStart: 0,
						sampleEnd: 3,
						sampleLoopStart: 0
					}
				],
				instrumentPositions: [2],
				currentTuningTable: Array.from({ length: 96 }, (_, i) => 1000 - i),
				channelSamplePositions: [2],
				channelSamplePhase: [0.5],
				channelPortamentoActive: [false],
				channelToneAccumulator: [0],
				channelNoiseAccumulator: [0],
				channelEnvelopeAccumulator: [0],
				channelAmplitudeSliding: [0],
				channelSlideStep: [0],
				channelToneSliding: [0],
				channelVibratoSliding: [0]
			};
			const registerState = {
				channels: [{ tone: 0 }]
			};
			const row = {
				note: { name: 5, octave: 2 },
				instrument: 0,
				effects: [{ effect: EffectAlgorithms.PORTAMENTO, delay: 1, parameter: 5 }]
			};

			driver._processNote(state, 0, row, registerState);

			expect(state.channelSamplePositions[0]).toBe(2);
			expect(state.channelSamplePhase[0]).toBe(0.5);
			expect(state.instrumentPositions[0]).toBe(2);
		});

		it('does not retrigger sample playback while portamento is active', () => {
			const driver = new AYAudioDriver();
			const state = {
				channelMuted: [false],
				channelSoundEnabled: [true],
				channelInstruments: [0],
				instruments: [
					{
						sampleData: [0, 64, 128, 192],
						sampleStart: 0,
						sampleEnd: 3,
						sampleLoopStart: 0
					}
				],
				instrumentPositions: [1],
				currentTuningTable: Array.from({ length: 96 }, (_, i) => 1000 - i),
				channelSamplePositions: [3],
				channelSamplePhase: [0.25],
				channelPortamentoActive: [true],
				channelToneAccumulator: [0],
				channelNoiseAccumulator: [0],
				channelEnvelopeAccumulator: [0],
				channelAmplitudeSliding: [0],
				channelSlideStep: [1],
				channelToneSliding: [0],
				channelVibratoSliding: [0]
			};
			const registerState = {
				channels: [{ tone: 0 }]
			};
			const row = {
				note: { name: 6, octave: 2 },
				instrument: 0,
				effects: [{ effect: 0, delay: 0, parameter: 0 }]
			};

			driver._processNote(state, 0, row, registerState);

			expect(state.channelSamplePositions[0]).toBe(3);
			expect(state.channelSamplePhase[0]).toBe(0.25);
			expect(state.instrumentPositions[0]).toBe(1);
		});

		it('restarts sample playback on a normal new note', () => {
			const driver = new AYAudioDriver();
			const state = {
				channelMuted: [false],
				channelSoundEnabled: [true],
				channelInstruments: [0],
				instruments: [
					{
						sampleData: [0, 64, 128, 192],
						sampleStart: 1,
						sampleEnd: 3,
						sampleLoopStart: 1
					}
				],
				instrumentPositions: [2],
				currentTuningTable: Array.from({ length: 96 }, (_, i) => 1000 - i),
				channelSamplePositions: [3],
				channelSamplePhase: [0.25],
				channelPortamentoActive: [false],
				channelToneAccumulator: [0],
				channelNoiseAccumulator: [0],
				channelEnvelopeAccumulator: [0],
				channelAmplitudeSliding: [0],
				channelSlideStep: [0],
				channelToneSliding: [0],
				channelVibratoSliding: [0]
			};
			const registerState = {
				channels: [{ tone: 0 }]
			};
			const row = {
				note: { name: 5, octave: 2 },
				instrument: 0,
				effects: [{ effect: 0, delay: 0, parameter: 0 }]
			};

			driver._processNote(state, 0, row, registerState);

			expect(state.channelSamplePositions[0]).toBe(1);
			expect(state.channelSamplePhase[0]).toBe(0);
			expect(state.instrumentPositions[0]).toBe(0);
		});

		it('resets timer pwm sweep phase on new note without portamento', () => {
			const driver = new AYAudioDriver();
			const state = {
				channelMuted: [false],
				channelSoundEnabled: [true],
				channelInstruments: [-1],
				instrumentPositions: [0],
				currentTuningTable: Array.from({ length: 96 }, (_, i) => 1000 + i),
				channelTimerPwmSweep: [30],
				channelPortamentoActive: [false],
				channelToneAccumulator: [0],
				channelNoiseAccumulator: [0],
				channelEnvelopeAccumulator: [0],
				channelAmplitudeSliding: [0],
				channelSlideStep: [0],
				channelToneSliding: [0],
				channelVibratoSliding: [0]
			};
			const registerState = {
				channels: [{ tone: 0 }]
			};
			const row = {
				note: { name: 5, octave: 2 },
				instrument: 0,
				effects: [{ effect: 0, delay: 0, parameter: 0 }]
			};

			driver._processNote(state, 0, row, registerState);

			expect(state.channelTimerPwmSweep[0]).toBe(-1);
		});

		it('preserves timer pwm sweep on new note when instrument requests it', () => {
			const driver = new AYAudioDriver();
			const state = {
				channelMuted: [false],
				channelSoundEnabled: [true],
				channelInstruments: [0],
				instrumentIdToIndex: new Map([[1, 0]]),
				instruments: [
					{
						rows: [{ tone: true, volume: 15 }],
						timerRows: [{ sid: true, timerWaveform: [15, 0] }],
						timerPwmPreserveOnNewNote: true
					}
				],
				instrumentPositions: [0],
				currentTuningTable: Array.from({ length: 96 }, (_, i) => 1000 + i),
				channelTimerPwmSweep: [30],
				channelPortamentoActive: [false],
				channelToneAccumulator: [0],
				channelNoiseAccumulator: [0],
				channelEnvelopeAccumulator: [0],
				channelAmplitudeSliding: [0],
				channelSlideStep: [0],
				channelToneSliding: [0],
				channelVibratoSliding: [0]
			};
			const registerState = {
				channels: [{ tone: 0 }]
			};
			const row = {
				note: { name: 5, octave: 2 },
				instrument: 0,
				effects: [{ effect: 0, delay: 0, parameter: 0 }]
			};

			driver._processNote(state, 0, row, registerState);

			expect(state.channelTimerPwmSweep[0]).toBe(30);
		});

		it('preserves timer pwm sweep on new note with new instrument when instrument requests it', () => {
			const driver = new AYAudioDriver();
			const state = {
				channelMuted: [false],
				channelSoundEnabled: [true],
				channelInstruments: [0],
				instrumentIdToIndex: new Map([
					[1, 0],
					[2, 1]
				]),
				instruments: [
					{
						rows: [{ tone: true, volume: 15 }],
						timerRows: [{ sid: true, timerWaveform: [15, 0] }]
					},
					{
						rows: [{ tone: true, volume: 15 }],
						timerRows: [{ sid: true, timerWaveform: [15, 0] }],
						timerPwmPreserveOnNewNote: true
					}
				],
				instrumentPositions: [0],
				currentTuningTable: Array.from({ length: 96 }, (_, i) => 1000 + i),
				channelTimerPwmSweep: [30],
				channelPortamentoActive: [false],
				channelToneAccumulator: [0],
				channelNoiseAccumulator: [0],
				channelEnvelopeAccumulator: [0],
				channelAmplitudeSliding: [0],
				channelSlideStep: [0],
				channelToneSliding: [0],
				channelVibratoSliding: [0]
			};
			const registerState = {
				channels: [{ tone: 0 }]
			};
			const row = {
				note: { name: 5, octave: 2 },
				instrument: 2,
				effects: [{ effect: 0, delay: 0, parameter: 0 }]
			};

			driver._processNote(state, 0, row, registerState);

			expect(state.channelTimerPwmSweep[0]).toBe(30);
		});

		it('preserves timer pwm sweep on note off when instrument requests it', () => {
			const driver = new AYAudioDriver();
			const state = {
				channelMuted: [false],
				channelSoundEnabled: [true],
				channelInstruments: [0],
				instruments: [
					{
						rows: [{ tone: true, volume: 15 }],
						timerRows: [{ sid: true, timerWaveform: [15, 0] }],
						timerPwmPreserveOnNewNote: true
					}
				],
				instrumentPositions: [0],
				channelTimerPwmSweep: [30],
				channelTimerEffectReset: [false],
				channelPortamentoActive: [false],
				channelToneAccumulator: [0],
				channelNoiseAccumulator: [0],
				channelEnvelopeAccumulator: [0],
				channelAmplitudeSliding: [0],
				channelSlideStep: [0],
				channelToneSliding: [0],
				channelVibratoSliding: [0]
			};
			const registerState = {
				channels: [{ tone: 1000 }]
			};
			const row = {
				note: { name: 1, octave: 0 },
				instrument: 0,
				effects: [{ effect: 0, delay: 0, parameter: 0 }]
			};

			driver._processNote(state, 0, row, registerState);

			expect(state.channelTimerPwmSweep[0]).toBe(30);
			expect(state.channelTimerEffectReset[0]).toBe(false);
		});

		it('preserves timer pwm sweep across note off followed by new note', () => {
			const driver = new AYAudioDriver();
			const state = {
				channelMuted: [false],
				channelSoundEnabled: [true],
				channelInstruments: [0],
				instruments: [
					{
						rows: [{ tone: true, volume: 15 }],
						timerRows: [{ sid: true, timerWaveform: [15, 0] }],
						timerPwmPreserveOnNewNote: true
					}
				],
				instrumentPositions: [0],
				currentTuningTable: Array.from({ length: 96 }, (_, i) => 1000 + i),
				channelTimerPwmSweep: [30],
				channelTimerEffectReset: [false],
				channelPortamentoActive: [false],
				channelToneAccumulator: [0],
				channelNoiseAccumulator: [0],
				channelEnvelopeAccumulator: [0],
				channelAmplitudeSliding: [0],
				channelSlideStep: [0],
				channelToneSliding: [0],
				channelVibratoSliding: [0]
			};
			const registerState = {
				channels: [{ tone: 1000 }]
			};

			driver._processNote(
				state,
				0,
				{
					note: { name: 1, octave: 0 },
					instrument: 0,
					effects: [{ effect: 0, delay: 0, parameter: 0 }]
				},
				registerState
			);
			expect(state.channelTimerPwmSweep[0]).toBe(30);

			driver._processNote(
				state,
				0,
				{
					note: { name: 5, octave: 2 },
					instrument: 0,
					effects: [{ effect: 0, delay: 0, parameter: 0 }]
				},
				registerState
			);
			expect(state.channelTimerPwmSweep[0]).toBe(30);
			expect(state.channelTimerEffectReset[0]).toBe(false);
		});

		it('does not set timer effect reset when pwm sweep is preserved on new note', () => {
			const driver = new AYAudioDriver();
			const state = {
				channelMuted: [false],
				channelSoundEnabled: [true],
				channelInstruments: [0],
				instrumentIdToIndex: new Map([[1, 0]]),
				instruments: [
					{
						rows: [{ tone: true, volume: 15 }],
						timerRows: [{ sid: true, timerWaveform: [15, 0] }],
						timerPwmPreserveOnNewNote: true
					}
				],
				instrumentPositions: [0],
				currentTuningTable: Array.from({ length: 96 }, (_, i) => 1000 + i),
				channelTimerPwmSweep: [30],
				channelTimerEffectReset: [false],
				channelPortamentoActive: [false],
				channelToneAccumulator: [0],
				channelNoiseAccumulator: [0],
				channelEnvelopeAccumulator: [0],
				channelAmplitudeSliding: [0],
				channelSlideStep: [0],
				channelToneSliding: [0],
				channelVibratoSliding: [0]
			};
			const registerState = {
				channels: [{ tone: 0 }]
			};
			const row = {
				note: { name: 5, octave: 2 },
				instrument: 0,
				effects: [{ effect: 0, delay: 0, parameter: 0 }]
			};

			driver._processNote(state, 0, row, registerState);

			expect(state.channelTimerEffectReset[0]).toBe(false);
		});
	});

	describe('processPatternRow', () => {
		it('muted channel gets volume 0 and mixer all false', () => {
			const driver = new AYAudioDriver();
			const state = {
				channelMuted: [false, true, false],
				channelSoundEnabled: [true, true, true],
				noiseBaseValue: 0,
				noisePreviousValue: 0,
				noiseAddValue: 0,
				envelopeAddValue: 0,
				channelEnvelopeEnabled: [false, true, false],
				currentTuningTable: [1000, 900],
				channelInstruments: [-1, -1, -1],
				channelToneAccumulator: [0, 0, 0],
				channelNoiseAccumulator: [0, 0, 0],
				channelEnvelopeAccumulator: [0, 0, 0],
				channelAmplitudeSliding: [0, 0, 0],
				channelSlideStep: [0, 0, 0],
				channelPortamentoActive: [false, false, false],
				channelVibratoSliding: [0, 0, 0],
				instrumentPositions: [0, 0, 0]
			};
			const registerState = {
				channels: [
					{ tone: 0, volume: 15, mixer: { tone: true, noise: true, envelope: false } },
					{ tone: 0, volume: 15, mixer: { tone: true, noise: true, envelope: false } },
					{ tone: 0, volume: 15, mixer: { tone: true, noise: true, envelope: false } }
				]
			};
			const pattern = {
				channels: [
					{ rows: [{ note: { name: 2, octave: 1 }, effects: [null] }] },
					{ rows: [{ note: { name: 2, octave: 1 }, effects: [null] }] },
					{ rows: [{ note: { name: 2, octave: 1 }, effects: [null] }] }
				]
			};
			const patternRow = { noiseValue: null };
			driver.processPatternRow(state, pattern, 0, patternRow, registerState);
			expect(registerState.channels[1].volume).toBe(0);
			expect(registerState.channels[1].mixer.tone).toBe(false);
			expect(registerState.channels[1].mixer.noise).toBe(false);
			expect(registerState.channels[1].mixer.envelope).toBe(false);
			expect(state.channelEnvelopeEnabled[1]).toBe(true);
		});

		it('note off (name 1) sets channelSoundEnabled false and tone 0', () => {
			const driver = new AYAudioDriver();
			const state = {
				channelMuted: [false, false, false],
				channelSoundEnabled: [true, true, true],
				noiseBaseValue: 0,
				noisePreviousValue: 0,
				noiseAddValue: 0,
				envelopeAddValue: 0,
				channelEnvelopeEnabled: [false, false, false],
				channelInstruments: [-1, -1, -1],
				currentTuningTable: [1000, 900],
				instrumentPositions: [0, 0, 0],
				channelToneAccumulator: [0, 0, 0],
				channelNoiseAccumulator: [0, 0, 0],
				channelEnvelopeAccumulator: [0, 0, 0],
				channelAmplitudeSliding: [0, 0, 0],
				channelSlideStep: [0, 0, 0],
				channelPortamentoActive: [false, false, false],
				channelVibratoSliding: [0, 0, 0]
			};
			const registerState = {
				channels: [
					{ tone: 100, volume: 10, mixer: { tone: true, noise: false, envelope: false } },
					{ tone: 100, volume: 10, mixer: { tone: true, noise: false, envelope: false } },
					{ tone: 100, volume: 10, mixer: { tone: true, noise: false, envelope: false } }
				]
			};
			const pattern = {
				channels: [
					{ rows: [{ note: { name: 1, octave: 0 }, effects: [null] }] },
					{ rows: [{ note: { name: 2, octave: 1 }, effects: [null] }] },
					{ rows: [{ note: { name: 2, octave: 1 }, effects: [null] }] }
				]
			};
			const patternRow = { noiseValue: null };
			driver.processPatternRow(state, pattern, 0, patternRow, registerState);
			expect(state.channelSoundEnabled[0]).toBe(false);
			expect(registerState.channels[0].tone).toBe(0);
		});

		it.each([
			{ pt3Mode: true, expectedNextNoise: 0 },
			{ pt3Mode: false, expectedNextNoise: 17 }
		])(
			'uses noise $expectedNextNoise on an empty row with PT3 mode $pt3Mode',
			({ pt3Mode, expectedNextNoise }) => {
				const driver = new AYAudioDriver();
				const state = new AyumiState();
				state.pt3Mode = pt3Mode;
				const pattern = { channels: [] };
				const registers = { channels: [] };

				driver.processPatternRow(state, pattern, 0, { noiseValue: 17 }, registers);
				expect(state.noiseBaseValue).toBe(17);
				driver.processPatternRow(state, pattern, 1, { noiseValue: 0 }, registers);
				expect(state.noiseBaseValue).toBe(expectedNextNoise);
			}
		);

		it.each([
			{ mode: 'PT3', pt3Mode: true, delay: 1, expected: [100, 107, 114, 121] },
			{ mode: 'PT3', pt3Mode: true, delay: 2, expected: [100, 100, 107, 107, 114] },
			{ mode: 'standard', pt3Mode: false, delay: 1, expected: [100, 107, 114, 121] },
			{ mode: 'standard', pt3Mode: false, delay: 0, expected: [100, 107, 107] }
		])(
			'plays the typed envelope period on the first tick of a slide in $mode mode with delay $delay',
			({ pt3Mode, delay, expected }) => {
				const driver = new AYAudioDriver();
				const state = new AyumiState(1);
				const registerState = new AYChipRegisterState(1);
				state.pt3Mode = pt3Mode;
				state.envelopeBaseValue = 100;
				const slide = pt3Mode
					? { effects: [{ effect: 9, delay, parameter: 7 }] }
					: { effects: [] };
				const patternRow = pt3Mode
					? {}
					: { envelopeEffect: { effect: 1, delay, parameter: 7 } };
				const pattern = {
					channels: [
						{ rows: [{ note: { name: 0 }, instrument: 0, envelopeShape: 0, ...slide }] }
					]
				};
				state.channelInstruments[0] = 0;
				driver.processPatternRow(state, pattern, 0, patternRow, registerState);
				const periods = expected.map(() => {
					driver.processInstruments(state, registerState);
					return registerState.envelopePeriod;
				});
				expect(periods).toEqual(expected);
			}
		);

		it.each([
			{ effect: 9, step: 7 },
			{ effect: 10, step: -7 }
		])(
			'applies PT3 channel effect $effect to the shared envelope from a muted channel',
			({ effect, step }) => {
				const driver = new AYAudioDriver();
				const state = new AyumiState(1);
				state.pt3Mode = true;
				state.channelMuted[0] = true;
				const pattern = {
					channels: [{ rows: [{ effects: [{ effect, delay: 2, parameter: 7 }] }] }]
				};
				driver.processPatternRow(state, pattern, 0, {}, { channels: [{}] });
				expect(state.envelopeSlideDelta).toBe(step);
				expect(state.envelopeSlideDelay).toBe(2);
			}
		);

		it.each([
			{ pt3Mode: true, expected: 123 },
			{ pt3Mode: false, expected: 456 }
		])(
			'uses envelope period $expected without a shape when PT3 mode is $pt3Mode',
			({ pt3Mode, expected }) => {
				const driver = new AYAudioDriver();
				const state = new AyumiState(1);
				state.pt3Mode = pt3Mode;
				state.channelInstruments[0] = 0;
				state.channelEnvelopeEnabled[0] = true;
				state.envelopeBaseValue = 123;
				const registers = { envelopePeriod: 123, channels: [{ mixer: {} }] };

				driver._processEnvelope(
					state,
					0,
					{ envelopeShape: 0 },
					{ envelopeValue: 456 },
					registers
				);
				expect(registers.envelopePeriod).toBe(expected);
				driver._processEnvelope(
					state,
					0,
					{ envelopeShape: 10 },
					{ envelopeValue: 789 },
					registers
				);
				expect(registers.envelopePeriod).toBe(789);
			}
		);

		it('noiseValue -1 resets noiseBaseValue and noisePreviousValue to 0', () => {
			const driver = new AYAudioDriver();
			const state = {
				channelMuted: [false],
				channelInstruments: [-1],
				currentTuningTable: [1000],
				noiseBaseValue: 5,
				noisePreviousValue: 5,
				noiseAddValue: 1,
				envelopeAddValue: 1,
				channelEnvelopeEnabled: [false],
				channelSoundEnabled: [false],
				instrumentPositions: [0],
				channelToneAccumulator: [0],
				channelNoiseAccumulator: [0],
				channelEnvelopeAccumulator: [0],
				channelAmplitudeSliding: [0],
				channelSlideStep: [0],
				channelPortamentoActive: [false],
				channelVibratoSliding: [0]
			};
			const registerState = {
				channels: [
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } }
				]
			};
			const pattern = {
				channels: [{ rows: [{ note: { name: 0, octave: 0 }, effects: [null] }] }]
			};
			driver.processPatternRow(state, pattern, 0, { noiseValue: -1 }, registerState);
			expect(state.noiseBaseValue).toBe(0);
			expect(state.noisePreviousValue).toBe(0);
			expect(state.noiseAddValue).toBe(0);
			expect(state.envelopeAddValue).toBe(0);
		});
	});

	describe('processInstruments', () => {
		it('channel with instrumentIndex -1 gets volume 0 and mixer all false', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			state.channelInstruments = [-1, 0, -1];
			state.channelOnOffCounter = [0, 0, 0];
			state.channelMuted = [false, false, false];
			state.channelSoundEnabled = [true, true, true];
			state.setInstruments(
				legacyInstruments([
					{
						id: '01',
						rows: [{ tone: true, volume: 15, noise: false, envelope: false }],
						loop: 0
					}
				])
			);
			state.setTuningTable([1000, 900]);
			state.channelCurrentNotes = [0, 1, 0];
			state.instrumentPositions = [0, 0, 0];
			state.envelopeEffectTable = -1;
			const registerState = {
				channels: [
					{ tone: 100, volume: 10, mixer: { tone: true, noise: false, envelope: false } },
					{ tone: 100, volume: 10, mixer: { tone: true, noise: false, envelope: false } },
					{ tone: 100, volume: 10, mixer: { tone: true, noise: false, envelope: false } }
				],
				noise: 0,
				envelopePeriod: 0,
				envelopeShape: 0,
				forceEnvelopeShapeWrite: false
			};
			driver.processInstruments(state, registerState);
			expect(registerState.channels[0].volume).toBe(0);
			expect(registerState.channels[0].mixer.tone).toBe(false);
			expect(registerState.channels[0].mixer.noise).toBe(false);
			expect(registerState.channels[0].mixer.envelope).toBe(false);
			expect(registerState.channels[2].volume).toBe(0);
		});

		it('E607 matches the waveform mask and E608 follows the instrument', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			state.setTuningTable([600]);
			state.setInstruments(
				legacyInstruments([
					{
						id: '01',
						rows: [{ tone: true, volume: 15, noise: false, envelope: true }],
						loop: 0
					}
				])
			);
			state.channelInstruments = [0, -1, -1];
			state.channelOnOffCounter = [0, 0, 0];
			state.channelMuted = [false, false, false];
			state.channelSoundEnabled = [true, false, false];
			state.channelEnvelopeEnabled = [true, false, false];
			state.channelPatternVolumes = [15, 15, 15];
			state.channelInstrumentVolumes = [15, 0, 0];
			state.channelAmplitudeSliding = [0, 0, 0];
			state.channelCurrentNotes = [0, 0, 0];
			state.instrumentPositions = [0, 0, 0];
			state.channelTimerPositions = [0, 0, 0];
			state.channelToneAccumulator = [0, 0, 0];
			state.channelNoiseAccumulator = [0, 0, 0];
			state.channelEnvelopeAccumulator = [0, 0, 0];
			state.channelTimerPwmSweep = [-1, -1, -1];
			state.channelTimerEffectReset = [false, false, false];
			state.envelopeOnOffCounter = 0;
			state.envelopeEffectTable = -1;
			const registers = () => ({
				channels: [0, 1, 2].map(() => ({
					tone: 600,
					volume: 15,
					mixer: { tone: true, noise: false, envelope: true }
				})),
				noise: 0,
				envelopePeriod: 0,
				envelopeShape: 0,
				forceEnvelopeShapeWrite: false
			});
			const row = (parameter: number) => ({
				note: { name: 0, octave: 0 },
				effects: [{ effect: 'E'.charCodeAt(0), delay: 6, parameter }]
			});
			const pattern = (parameter: number) => ({
				channels: [0, 1, 2].map(() => ({ rows: [row(parameter)] }))
			});
			const masked = registers();
			driver.processPatternRow(state, pattern(7), 0, { noiseValue: -1 }, masked);
			expect(state.channelSourceMask[0]).toBe(7);
			driver.processInstruments(state, masked);
			expect(masked.channels[0].mixer.tone).toBe(true);
			expect(masked.channels[0].mixer.noise).toBe(true);
			expect(masked.channels[0].mixer.envelope).toBe(true);
			expect(masked.channels[0].volume & 16).toBe(16);

			state.instrumentPositions = [0, 0, 0];
			const held = registers();
			driver.processInstruments(state, held);
			expect(held.channels[0].mixer.tone).toBe(true);
			expect(held.channels[0].mixer.noise).toBe(true);
			expect(held.channels[0].mixer.envelope).toBe(true);

			state.channelEnvelopeEnabled[0] = false;
			state.instrumentPositions = [0, 0, 0];
			const shapeOff = registers();
			driver.processInstruments(state, shapeOff);
			expect(shapeOff.channels[0].mixer.tone).toBe(true);
			expect(shapeOff.channels[0].mixer.noise).toBe(true);
			expect(shapeOff.channels[0].mixer.envelope).toBe(false);
			expect(shapeOff.channels[0].volume & 16).toBe(0);
			expect(shapeOff.channels[0].volume & 15).toBeGreaterThan(0);
			state.channelEnvelopeEnabled[0] = true;

			state.instrumentPositions = [0, 0, 0];
			const envelopeOnly = registers();
			driver.processPatternRow(state, pattern(4), 0, { noiseValue: -1 }, envelopeOnly);
			driver.processInstruments(state, envelopeOnly);
			expect(envelopeOnly.channels[0].mixer.tone).toBe(false);
			expect(envelopeOnly.channels[0].mixer.noise).toBe(false);
			expect(envelopeOnly.channels[0].mixer.envelope).toBe(true);
			expect(envelopeOnly.channels[0].volume & 16).toBe(16);

			state.instrumentPositions = [0, 0, 0];
			const silent = registers();
			driver.processPatternRow(state, pattern(0), 0, { noiseValue: -1 }, silent);
			driver.processInstruments(state, silent);
			expect(silent.channels[0].mixer.tone).toBe(false);
			expect(silent.channels[0].mixer.noise).toBe(false);
			expect(silent.channels[0].mixer.envelope).toBe(false);
			expect(silent.channels[0].volume & 16).toBe(0);

			state.instrumentPositions = [0, 0, 0];
			const restored = registers();
			driver.processPatternRow(state, pattern(8), 0, { noiseValue: -1 }, restored);
			expect(state.channelSourceMask[0]).toBeNull();
			driver.processInstruments(state, restored);
			expect(restored.channels[0].mixer.tone).toBe(true);
			expect(restored.channels[0].mixer.envelope).toBe(true);
			expect(restored.channels[0].volume & 16).toBe(16);
		});

		it('steps E6TX each tick and lets a literal E6 replace the table', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			state.setTuningTable([600]);
			state.setTables([{ id: 1, rows: [1, 8, 2], loop: 0 }]);
			state.setInstruments(
				legacyInstruments([
					{
						id: '01',
						rows: [{ tone: true, volume: 15, noise: false, envelope: true }],
						loop: 0
					}
				])
			);
			state.channelInstruments = [0, -1, -1];
			state.channelOnOffCounter = [0, 0, 0];
			state.channelMuted = [false, false, false];
			state.channelSoundEnabled = [true, false, false];
			state.channelEnvelopeEnabled = [true, false, false];
			state.channelPatternVolumes = [15, 15, 15];
			state.channelInstrumentVolumes = [15, 0, 0];
			state.channelAmplitudeSliding = [0, 0, 0];
			state.channelCurrentNotes = [0, 0, 0];
			state.instrumentPositions = [0, 0, 0];
			state.channelTimerPositions = [0, 0, 0];
			state.channelToneAccumulator = [0, 0, 0];
			state.channelNoiseAccumulator = [0, 0, 0];
			state.channelEnvelopeAccumulator = [0, 0, 0];
			state.channelTimerPwmSweep = [-1, -1, -1];
			state.channelTimerEffectReset = [false, false, false];
			state.envelopeOnOffCounter = 0;
			state.envelopeEffectTable = -1;
			const registers = () => ({
				channels: [0, 1, 2].map(() => ({
					tone: 600,
					volume: 15,
					mixer: { tone: true, noise: false, envelope: true }
				})),
				noise: 0,
				envelopePeriod: 0,
				envelopeShape: 0,
				forceEnvelopeShapeWrite: false
			});
			const pattern = {
				channels: [0, 1, 2].map((index) => ({
					rows: [
						{
							note: { name: 0, octave: 0 },
							effects:
								index === 0
									? [
											{
												effect: 'E'.charCodeAt(0),
												delay: 6,
												parameter: 0,
												tableIndex: 1
											}
										]
									: [null]
						}
					]
				}))
			};
			const first = registers();
			driver.processPatternRow(state, pattern, 0, { noiseValue: -1 }, first);
			expect(state.channelSourceMask[0]).toBe(1);
			expect(state.channelMixerTableIndex[0]).toBe(1);
			driver.processInstruments(state, first);
			expect(first.channels[0].mixer.tone).toBe(true);
			expect(first.channels[0].mixer.noise).toBe(false);
			expect(first.channels[0].mixer.envelope).toBe(false);
			expect(state.channelSourceMask[0]).toBeNull();

			state.instrumentPositions = [0, 0, 0];
			const second = registers();
			driver.processInstruments(state, second);
			expect(second.channels[0].mixer.tone).toBe(true);
			expect(second.channels[0].mixer.envelope).toBe(true);
			expect(state.channelSourceMask[0]).toBe(2);

			state.instrumentPositions = [0, 0, 0];
			const third = registers();
			driver.processInstruments(state, third);
			expect(third.channels[0].mixer.tone).toBe(false);
			expect(third.channels[0].mixer.noise).toBe(true);
			expect(state.channelSourceMask[0]).toBe(1);

			const literal = {
				channels: [0, 1, 2].map((index) => ({
					rows: [
						{
							note: { name: 0, octave: 0 },
							effects:
								index === 0
									? [{ effect: 'E'.charCodeAt(0), delay: 6, parameter: 7 }]
									: [null]
						}
					]
				}))
			};
			driver.processPatternRow(state, literal, 0, { noiseValue: -1 }, registers());
			expect(state.channelMixerTableIndex[0]).toBe(-1);
			expect(state.channelSourceMask[0]).toBe(7);
			state.instrumentPositions = [0, 0, 0];
			driver.processInstruments(state, registers());
			expect(state.channelSourceMask[0]).toBe(7);
			expect(describeAyEffect({ effect: 'E'.charCodeAt(0), delay: 6, tableIndex: 1 })).toBe(
				'E6TY: Waveform (Y: table)'
			);
		});

		it('preserves channelEnvelopeEnabled through mute and restores envelope mixer on unmute', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			state.setTuningTable([600]);
			state.setInstruments(
				legacyInstruments([
					{
						id: '01',
						rows: [{ tone: true, volume: 15, noise: false, envelope: true }],
						loop: 0
					}
				])
			);
			state.channelInstruments = [0, -1, -1];
			state.channelOnOffCounter = [0, 0, 0];
			state.channelMuted = [true, false, false];
			state.channelSoundEnabled = [true, false, false];
			state.channelEnvelopeEnabled = [true, false, false];
			state.channelPatternVolumes = [15, 15, 15];
			state.channelInstrumentVolumes = [15, 0, 0];
			state.channelAmplitudeSliding = [0, 0, 0];
			state.channelCurrentNotes = [0, 0, 0];
			state.instrumentPositions = [0, 0, 0];
			state.channelTimerPositions = [0, 0, 0];
			state.channelToneAccumulator = [0, 0, 0];
			state.channelNoiseAccumulator = [0, 0, 0];
			state.channelEnvelopeAccumulator = [0, 0, 0];
			state.channelTimerPwmSweep = [-1, -1, -1];
			state.channelTimerEffectReset = [false, false, false];
			state.envelopeOnOffCounter = 0;
			state.envelopeEffectTable = -1;
			const registerState = {
				channels: [
					{ tone: 600, volume: 15, mixer: { tone: true, noise: false, envelope: true } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } }
				],
				noise: 0,
				envelopePeriod: 100,
				envelopeShape: 12,
				forceEnvelopeShapeWrite: false
			};

			driver.processInstruments(state, registerState);
			expect(state.channelEnvelopeEnabled[0]).toBe(true);
			expect(registerState.channels[0].volume).toBe(0);
			expect(registerState.channels[0].mixer.envelope).toBe(false);

			state.channelMuted[0] = false;
			driver.processInstruments(state, registerState);
			expect(state.channelEnvelopeEnabled[0]).toBe(true);
			expect(registerState.channels[0].mixer.envelope).toBe(true);
			expect(registerState.channels[0].volume & 16).toBe(16);
		});

		it('muted channel gets volume 0 in processInstruments', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			state.channelInstruments = [0, 0, 0];
			state.channelOnOffCounter = [0, 0, 0];
			state.channelMuted = [false, true, false];
			state.channelSoundEnabled = [true, true, true];
			state.setInstruments(
				legacyInstruments([
					{
						id: '01',
						rows: [{ tone: true, volume: 15, noise: false, envelope: false }],
						loop: 0
					}
				])
			);
			state.setTuningTable([1000, 900]);
			state.channelCurrentNotes = [0, 0, 0];
			state.instrumentPositions = [0, 0, 0];
			state.envelopeEffectTable = -1;
			const registerState = {
				channels: [
					{ tone: 100, volume: 10, mixer: { tone: true, noise: false, envelope: false } },
					{ tone: 100, volume: 10, mixer: { tone: true, noise: false, envelope: false } },
					{ tone: 100, volume: 10, mixer: { tone: true, noise: false, envelope: false } }
				],
				noise: 0,
				envelopePeriod: 0,
				envelopeShape: 0,
				forceEnvelopeShapeWrite: false
			};
			driver.processInstruments(state, registerState);
			expect(registerState.channels[1].volume).toBe(0);
		});

		it('channel with valid instrument and sound enabled writes volume and mixer from instrument row', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			state.setTuningTable([600, 700, 800]);
			state.setInstruments(
				legacyInstruments([
					{
						id: '01',
						rows: [{ tone: true, volume: 12, noise: false, envelope: false }],
						loop: 0
					}
				])
			);
			state.channelInstruments[0] = 0;
			state.channelInstruments[1] = -1;
			state.channelInstruments[2] = -1;
			state.channelSoundEnabled[0] = true;
			state.channelCurrentNotes[0] = 0;
			state.instrumentPositions[0] = 0;
			state.envelopeEffectTable = -1;
			const registerState = {
				channels: [
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } }
				],
				noise: 0,
				envelopePeriod: 0,
				envelopeShape: 0,
				forceEnvelopeShapeWrite: false
			};
			driver.processInstruments(state, registerState);
			expect(registerState.channels[0].volume).toBe(12);
			expect(registerState.channels[0].mixer.tone).toBe(true);
			expect(registerState.channels[0].mixer.noise).toBe(false);
			expect(registerState.channels[1].volume).toBe(0);
			expect(registerState.channels[1].mixer.tone).toBe(false);
		});

		it('instrument with empty rows uses default row (tone on, volume 15)', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			state.channelInstruments = [0, -1, -1];
			state.channelOnOffCounter = [0, 0, 0];
			state.channelMuted = [false, false, false];
			state.channelSoundEnabled = [true, false, false];
			state.setInstruments(legacyInstruments([{ id: '01', rows: [], loop: 0, name: 'I01' }]));
			state.setTuningTable([500]);
			state.channelCurrentNotes = [0, 0, 0];
			state.instrumentPositions = [0, 0, 0];
			state.envelopeEffectTable = -1;
			const registerState = {
				channels: [
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } }
				],
				noise: 0,
				envelopePeriod: 0,
				envelopeShape: 0,
				forceEnvelopeShapeWrite: false
			};
			driver.processInstruments(state, registerState);
			expect(registerState.channels[0].tone).toBe(500);
			expect(registerState.channels[0].volume).toBe(15);
			expect(registerState.channels[0].mixer.tone).toBe(true);
			expect(registerState.channels[0].mixer.noise).toBe(false);
		});

		it('sample instruments ignore leftover mixer volume fadeout', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			state.setTuningTable([600]);
			state.setInstruments(
				legacyInstruments([
					{
						id: '01',
						rows: [
							{
								tone: true,
								volume: 15,
								noise: false,
								envelope: false,
								amplitudeSliding: false
							},
							{
								tone: true,
								volume: 10,
								noise: false,
								envelope: false,
								amplitudeSliding: false
							},
							{
								tone: true,
								volume: 5,
								noise: false,
								envelope: false,
								amplitudeSliding: false
							},
							{
								tone: true,
								volume: 0,
								noise: false,
								envelope: false,
								amplitudeSliding: false
							}
						],
						loop: 3,
						sampleData: [0, 64, 128, 192],
						sampleRate: 44100,
						sampleStart: 0,
						sampleEnd: 3,
						sampleLoopStart: 0,
						sampleLoopEnabled: true
					}
				])
			);
			state.channelInstruments = [0, -1, -1];
			state.channelOnOffCounter = [0, 0, 0];
			state.channelMuted = [false, false, false];
			state.channelSoundEnabled = [true, false, false];
			state.channelPatternVolumes = [15, 15, 15];
			state.channelInstrumentVolumes = [15, 0, 0];
			state.channelAmplitudeSliding = [0, 0, 0];
			state.channelCurrentNotes = [0, 0, 0];
			state.instrumentPositions = [0, 0, 0];
			state.channelTimerPositions = [0, 0, 0];
			state.envelopeEffectTable = -1;
			const registerState = {
				channels: [
					{ tone: 600, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } }
				],
				noise: 0,
				envelopePeriod: 0,
				envelopeShape: 0,
				forceEnvelopeShapeWrite: false
			};

			for (let tick = 0; tick < 8; tick++) {
				driver.processInstruments(state, registerState);
				expect(registerState.channels[0].volume).toBe(15);
				expect(registerState.channels[0].mixer.tone).toBe(false);
				expect(registerState.channels[0].mixer.noise).toBe(false);
				expect(registerState.channels[0].timerEffects.sid.baseVolume).toBe(15);
			}
			expect(state.channelAmplitudeSliding[0]).toBe(0);
		});

		it('sample instruments ignore leftover mixer amplitude slide', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			state.setTuningTable([600]);
			state.setInstruments(
				legacyInstruments([
					{
						id: '01',
						rows: [
							{
								tone: true,
								volume: 15,
								noise: false,
								envelope: false,
								amplitudeSliding: true,
								amplitudeSlideUp: false
							}
						],
						loop: 0,
						sampleData: [255],
						sampleRate: 44100,
						sampleStart: 0,
						sampleEnd: 0,
						sampleLoopStart: 0,
						sampleLoopEnabled: true
					}
				])
			);
			state.channelInstruments = [0, -1, -1];
			state.channelOnOffCounter = [0, 0, 0];
			state.channelMuted = [false, false, false];
			state.channelSoundEnabled = [true, false, false];
			state.channelPatternVolumes = [15, 15, 15];
			state.channelInstrumentVolumes = [15, 0, 0];
			state.channelAmplitudeSliding = [0, 0, 0];
			state.channelCurrentNotes = [0, 0, 0];
			state.instrumentPositions = [0, 0, 0];
			state.channelTimerPositions = [0, 0, 0];
			state.envelopeEffectTable = -1;
			const registerState = {
				channels: [
					{ tone: 600, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } }
				],
				noise: 0,
				envelopePeriod: 0,
				envelopeShape: 0,
				forceEnvelopeShapeWrite: false
			};

			for (let tick = 0; tick < 16; tick++) {
				driver.processInstruments(state, registerState);
			}
			expect(registerState.channels[0].volume).toBe(15);
			expect(state.channelAmplitudeSliding[0]).toBe(0);
			expect(registerState.channels[0].timerEffects.sid.baseVolume).toBe(15);
		});
	});

	describe('pattern envelope shape', () => {
		function createEnvelopeState() {
			const state = new AyumiState();
			state.setInstruments(
				legacyInstruments([
					{
						id: '01',
						rows: [{ tone: true, volume: 15, noise: false, envelope: true }],
						loop: 0
					}
				])
			);
			state.channelInstruments = [0, -1, -1];
			state.channelMuted = [false, false, false];
			state.channelSoundEnabled = [true, false, false];
			state.channelEnvelopeEnabled = [false, false, false];
			state.instrumentPositions = [0, 0, 0];
			state.envelopeOnOffCounter = 0;
			return state;
		}

		function createRegisterState() {
			return {
				channels: [
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } }
				],
				noise: 0,
				envelopePeriod: 0,
				envelopeShape: 0,
				forceEnvelopeShapeWrite: false
			};
		}

		it('does not enable hardware envelope when the pattern shape is missing', () => {
			const driver = new AYAudioDriver();
			const state = createEnvelopeState();
			const registerState = createRegisterState();
			driver._processEnvelope(state, 0, {}, { envelopeValue: null }, registerState);
			expect(state.channelEnvelopeEnabled[0]).toBe(false);
			expect(registerState.channels[0].mixer.envelope).toBe(false);
			expect(registerState.envelopePeriod).toBe(0);
			expect(registerState.forceEnvelopeShapeWrite).toBe(false);
		});

		it('does not enable hardware envelope when the pattern shape is empty', () => {
			const driver = new AYAudioDriver();
			const state = createEnvelopeState();
			const registerState = createRegisterState();
			driver._processEnvelope(
				state,
				0,
				{ envelopeShape: 0 },
				{ envelopeValue: null },
				registerState
			);
			expect(state.channelEnvelopeEnabled[0]).toBe(false);
			expect(registerState.channels[0].mixer.envelope).toBe(false);
			expect(registerState.envelopePeriod).toBe(0);
		});

		it('disables hardware envelope when the pattern shape is F', () => {
			const driver = new AYAudioDriver();
			const state = createEnvelopeState();
			state.channelEnvelopeEnabled = [true, false, false];
			const registerState = createRegisterState();
			registerState.channels[0].mixer.envelope = true;
			driver._processEnvelope(
				state,
				0,
				{ envelopeShape: 15 },
				{ envelopeValue: null },
				registerState
			);
			expect(state.channelEnvelopeEnabled[0]).toBe(false);
			expect(registerState.channels[0].mixer.envelope).toBe(false);
		});

		it('enables hardware envelope when a real pattern shape is set', () => {
			const driver = new AYAudioDriver();
			const state = createEnvelopeState();
			const registerState = createRegisterState();
			driver._processEnvelope(
				state,
				0,
				{ envelopeShape: 12 },
				{ envelopeValue: null },
				registerState
			);
			expect(state.channelEnvelopeEnabled[0]).toBe(true);
			expect(registerState.channels[0].mixer.envelope).toBe(true);
			expect(registerState.envelopeShape).toBe(12);
		});

		it('plays the instrument envelope shape and uses the shape column when the step is 0', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			state.setInstruments([
				{
					id: '01',
					macros: {
						tone: { values: [true], loop: 0 },
						noise: { values: [false], loop: 0 },
						envelope: { values: [true], loop: 0 },
						volume: { values: [15], loop: 0 },
						amplitudeSlide: { values: [0], loop: 0 },
						envelopeShape: { values: [4], loop: 0 }
					}
				}
			]);
			state.setTuningTable([500]);
			state.channelInstruments = [0, -1, -1];
			state.channelMuted = [false, false, false];
			state.channelSoundEnabled = [true, false, false];
			state.channelEnvelopeEnabled = [false, false, false];
			state.channelPatternVolumes = [15, 15, 15];
			state.channelInstrumentVolumes = [15, 0, 0];
			state.channelAmplitudeSliding = [0, 0, 0];
			state.instrumentPositions = [0, 0, 0];
			state.channelTimerPositions = [0, 0, 0];
			state.channelOnOffCounter = [0, 0, 0];
			state.envelopeOnOffCounter = 0;
			state.envelopeEffectTable = -1;
			state.channelCurrentNotes = [0, 0, 0];
			state.channelToneAccumulator = [0, 0, 0];
			state.channelNoiseAccumulator = [0, 0, 0];
			state.channelEnvelopeAccumulator = [0, 0, 0];
			state.channelTimerPwmSweep = [-1, -1, -1];
			state.channelTimerEffectReset = [false, false, false];
			const registerState = createRegisterState();
			registerState.channels[0].tone = 500;

			driver._processEnvelope(
				state,
				0,
				{ envelopeShape: 12 },
				{ envelopeValue: null },
				registerState
			);
			driver.processInstruments(state, registerState);
			expect(registerState.envelopeShape).toBe(4);
			expect(state.channelEnvelopeEnabled[0]).toBe(true);
			expect(registerState.channels[0].mixer.envelope).toBe(true);
			expect(registerState.forceEnvelopeShapeWrite).toBe(true);

			registerState.forceEnvelopeShapeWrite = false;
			driver.processInstruments(state, registerState);
			expect(registerState.envelopeShape).toBe(4);
			expect(registerState.forceEnvelopeShapeWrite).toBe(false);

			state.instruments[0].macros.envelopeShape = { values: [0], loop: 0 };
			driver._processEnvelope(
				state,
				0,
				{ envelopeShape: 9 },
				{ envelopeValue: null },
				registerState
			);
			driver.processInstruments(state, registerState);
			expect(registerState.envelopeShape).toBe(9);
			expect(state.channelEnvelopeEnabled[0]).toBe(true);

			state.instruments[0].macros.envelopeShape = { values: [15], loop: 0 };
			registerState.forceEnvelopeShapeWrite = false;
			driver.processInstruments(state, registerState);
			expect(state.channelEnvelopeEnabled[0]).toBe(false);
			expect(registerState.channels[0].mixer.envelope).toBe(false);
			expect(registerState.envelopeShape).toBe(9);
			expect(registerState.forceEnvelopeShapeWrite).toBe(false);
		});

		it('alternates the shape column with the instrument shape', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			state.setInstruments([
				{
					id: '01',
					macros: {
						tone: { values: [true], loop: 0 },
						noise: { values: [false], loop: 0 },
						envelope: { values: [true], loop: 0 },
						volume: { values: [15], loop: 0 },
						amplitudeSlide: { values: [0], loop: 0 },
						envelopeShape: { values: [0, 5], loop: 0 }
					}
				}
			]);
			state.setTuningTable([500]);
			state.channelInstruments = [0, -1, -1];
			state.channelMuted = [false, false, false];
			state.channelSoundEnabled = [true, false, false];
			state.channelEnvelopeEnabled = [true, false, false];
			state.channelPatternVolumes = [15, 15, 15];
			state.channelInstrumentVolumes = [15, 0, 0];
			state.channelAmplitudeSliding = [0, 0, 0];
			state.instrumentPositions = [0, 0, 0];
			state.channelTimerPositions = [0, 0, 0];
			state.channelOnOffCounter = [0, 0, 0];
			state.envelopeOnOffCounter = 0;
			state.envelopeEffectTable = -1;
			state.channelCurrentNotes = [0, 0, 0];
			state.channelToneAccumulator = [0, 0, 0];
			state.channelNoiseAccumulator = [0, 0, 0];
			state.channelEnvelopeAccumulator = [0, 0, 0];
			state.channelTimerPwmSweep = [-1, -1, -1];
			state.channelTimerEffectReset = [false, false, false];
			state.channelPatternEnvelopeShapes = [4, 0, 0];
			const registerState = createRegisterState();
			registerState.channels[0].tone = 500;
			registerState.envelopeShape = 4;
			driver._processEnvelope(
				state,
				0,
				{ envelopeShape: 4 },
				{ envelopeValue: null },
				registerState
			);

			const shapes = [];
			for (let step = 0; step < 4; step++) {
				registerState.forceEnvelopeShapeWrite = false;
				driver.processInstruments(state, registerState);
				shapes.push(registerState.envelopeShape);
				expect(registerState.forceEnvelopeShapeWrite).toBe(false);
			}
			expect(shapes).toEqual([4, 5, 4, 5]);

			driver._processEnvelope(
				state,
				0,
				{ envelopeShape: 0 },
				{ envelopeValue: null },
				registerState
			);
			expect(state.channelPatternEnvelopeShapes[0]).toBe(0);
			expect(state.channelEnvelopeColumnShape[0]).toBe(4);
			registerState.forceEnvelopeShapeWrite = false;
			driver.processInstruments(state, registerState);
			expect(registerState.envelopeShape).toBe(4);
		});
	});

	describe('syncbuzzer envelope shape ownership', () => {
		function createSyncbuzzerInstrument(timerWaveform: number[]) {
			return {
				id: '01',
				rows: [{ tone: true, volume: 15, noise: false, envelope: true }],
				loop: 0,
				timerRows: [{ syncbuzzer: true, timerWaveform }]
			};
		}

		it('keeps the last pattern shape for syncbuzzer zeros when the pattern cell is empty', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			state.setInstruments(
				legacyInstruments([
					{
						id: '01',
						rows: [
							{
								tone: true,
								volume: 15,
								noise: false,
								envelope: true,
								envelopeShape: 15
							}
						],
						loop: 0,
						timerRows: [{ syncbuzzer: true, timerWaveform: [12, 0] }]
					}
				])
			);
			state.setTuningTable([500]);
			state.channelInstruments = [0, -1, -1];
			state.channelMuted = [false, false, false];
			state.channelSoundEnabled = [true, false, false];
			state.channelEnvelopeEnabled = [false, false, false];
			state.channelPatternVolumes = [15, 15, 15];
			state.channelInstrumentVolumes = [15, 0, 0];
			state.channelAmplitudeSliding = [0, 0, 0];
			state.instrumentPositions = [0, 0, 0];
			state.channelTimerPositions = [0, 0, 0];
			state.channelOnOffCounter = [0, 0, 0];
			state.envelopeOnOffCounter = 0;
			state.envelopeEffectTable = -1;
			state.channelCurrentNotes = [0, 0, 0];
			state.channelToneAccumulator = [0, 0, 0];
			state.channelNoiseAccumulator = [0, 0, 0];
			state.channelEnvelopeAccumulator = [0, 0, 0];
			state.channelTimerPwmSweep = [-1, -1, -1];
			state.channelTimerEffectReset = [false, false, false];

			const registerState = {
				channels: [
					{
						tone: 500,
						volume: 15,
						mixer: { tone: true, noise: false, envelope: false },
						timerEffects: undefined
					},
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } }
				],
				noise: 0,
				envelopePeriod: 0,
				envelopeShape: 0,
				forceEnvelopeShapeWrite: false
			};

			driver._processEnvelope(
				state,
				0,
				{ envelopeShape: 12 },
				{ envelopeValue: null },
				registerState
			);
			driver._processEnvelope(
				state,
				0,
				{ envelopeShape: 0 },
				{ envelopeValue: null },
				registerState
			);
			driver.processInstruments(state, registerState);

			expect(state.channelPatternEnvelopeShapes[0]).toBe(0);
			expect(state.channelEnvelopeColumnShape[0]).toBe(12);
			expect(registerState.channels[0].timerEffects.syncbuzzer.waveform).toEqual([12, 12]);
		});

		it('plays the syncbuzzer shape when the pattern shape is F and the mixer shape is 0', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			state.setInstruments(legacyInstruments([createSyncbuzzerInstrument([12])]));
			state.setTuningTable([500]);
			state.channelInstruments = [0, -1, -1];
			state.channelMuted = [false, false, false];
			state.channelSoundEnabled = [true, false, false];
			state.channelEnvelopeEnabled = [false, false, false];
			state.channelPatternVolumes = [15, 15, 15];
			state.channelInstrumentVolumes = [15, 0, 0];
			state.channelAmplitudeSliding = [0, 0, 0];
			state.instrumentPositions = [0, 0, 0];
			state.channelTimerPositions = [0, 0, 0];
			state.channelOnOffCounter = [0, 0, 0];
			state.envelopeOnOffCounter = 0;
			state.envelopeEffectTable = -1;
			state.channelCurrentNotes = [0, 0, 0];
			state.channelToneAccumulator = [0, 0, 0];
			state.channelNoiseAccumulator = [0, 0, 0];
			state.channelEnvelopeAccumulator = [0, 0, 0];
			state.channelTimerPwmSweep = [-1, -1, -1];
			state.channelTimerEffectReset = [false, false, false];

			const registerState = {
				channels: [
					{
						tone: 500,
						volume: 15,
						mixer: { tone: true, noise: false, envelope: false },
						timerEffects: undefined
					},
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } }
				],
				noise: 0,
				envelopePeriod: 0,
				envelopeShape: 0,
				forceEnvelopeShapeWrite: false
			};

			driver._processEnvelope(
				state,
				0,
				{ envelopeShape: 15 },
				{ envelopeValue: null },
				registerState
			);
			driver.processInstruments(state, registerState);

			expect(state.channelEnvelopeEnabled[0]).toBe(true);
			expect(registerState.channels[0].mixer.envelope).toBe(true);
			expect(registerState.envelopeShape).toBe(0);
			expect(registerState.forceEnvelopeShapeWrite).toBe(false);
			expect(registerState.channels[0].timerEffects.syncbuzzer.waveform).toEqual([12]);
		});

		it('still turns the envelope off on pattern F when every syncbuzzer step is 0', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			state.setInstruments(legacyInstruments([createSyncbuzzerInstrument([0])]));
			state.channelInstruments = [0, -1, -1];
			state.channelMuted = [false, false, false];
			state.channelSoundEnabled = [true, false, false];
			state.channelEnvelopeEnabled = [true, false, false];
			state.instrumentPositions = [0, 0, 0];
			state.channelTimerPositions = [0, 0, 0];
			state.envelopeOnOffCounter = 0;

			const registerState = {
				channels: [
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: true } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } }
				],
				noise: 0,
				envelopePeriod: 0,
				envelopeShape: 0,
				forceEnvelopeShapeWrite: false
			};

			driver._processEnvelope(
				state,
				0,
				{ envelopeShape: 15 },
				{ envelopeValue: null },
				registerState
			);

			expect(state.channelEnvelopeEnabled[0]).toBe(false);
			expect(registerState.channels[0].mixer.envelope).toBe(false);
		});

		it('does not write pattern envelope shape to R13 when syncbuzzer is active', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			state.setInstruments(legacyInstruments([createSyncbuzzerInstrument([9, 13])]));
			state.channelInstruments = [0, -1, -1];
			state.channelMuted = [false, false, false];
			state.channelSoundEnabled = [true, false, false];
			state.channelEnvelopeEnabled = [false, false, false];
			state.instrumentPositions = [0, 0, 0];
			state.channelTimerPositions = [0, 0, 0];
			state.envelopeOnOffCounter = 0;

			const registerState = {
				channels: [
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } }
				],
				noise: 0,
				envelopePeriod: 0,
				envelopeShape: 0,
				forceEnvelopeShapeWrite: false
			};

			driver._processEnvelope(
				state,
				0,
				{ envelopeShape: 12 },
				{ envelopeValue: null },
				registerState
			);

			expect(registerState.envelopeShape).toBe(0);
			expect(registerState.forceEnvelopeShapeWrite).toBe(false);
			expect(state.channelEnvelopeEnabled[0]).toBe(true);
			expect(state.channelPatternEnvelopeShapes[0]).toBe(12);
		});

		it('uses pattern shape only as syncbuzzer zero placeholder, not as an extra step', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			state.setInstruments(legacyInstruments([createSyncbuzzerInstrument([9, 13])]));
			state.setTuningTable([500]);
			state.channelInstruments = [0, -1, -1];
			state.channelMuted = [false, false, false];
			state.channelSoundEnabled = [true, false, false];
			state.channelEnvelopeEnabled = [true, false, false];
			state.channelPatternVolumes = [15, 15, 15];
			state.channelInstrumentVolumes = [15, 0, 0];
			state.channelAmplitudeSliding = [0, 0, 0];
			state.instrumentPositions = [0, 0, 0];
			state.channelTimerPositions = [0, 0, 0];
			state.channelOnOffCounter = [0, 0, 0];
			state.envelopeOnOffCounter = 0;
			state.envelopeEffectTable = -1;
			state.channelPatternEnvelopeShapes = [12, 0, 0];
			state.channelCurrentNotes = [0, 0, 0];
			state.channelToneAccumulator = [0, 0, 0];
			state.channelNoiseAccumulator = [0, 0, 0];
			state.channelEnvelopeAccumulator = [0, 0, 0];
			state.channelTimerPwmSweep = [-1, -1, -1];
			state.channelTimerEffectReset = [false, false, false];

			const registerState = {
				channels: [
					{
						tone: 500,
						volume: 15,
						mixer: { tone: true, noise: false, envelope: true },
						timerEffects: undefined
					},
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } }
				],
				noise: 0,
				envelopePeriod: 0,
				envelopeShape: 0,
				forceEnvelopeShapeWrite: false
			};

			driver.processInstruments(state, registerState);

			expect(registerState.forceEnvelopeShapeWrite).toBe(false);
			expect(registerState.channels[0].timerEffects.syncbuzzer.waveform).toEqual([9, 13]);
		});

		it('plays syncbuzzer when its waveform has a shape and the envelope column is empty', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			state.setInstruments(
				legacyInstruments([
					{
						id: '01',
						rows: [
							{
								tone: true,
								volume: 15,
								noise: false,
								envelope: true,
								envelopeShape: 0
							}
						],
						loop: 0,
						timerRows: [{ syncbuzzer: true, timerWaveform: [13, 0], detune: 1 }]
					}
				])
			);
			state.setTuningTable([500]);
			state.channelInstruments = [0, -1, -1];
			state.channelMuted = [false, false, false];
			state.channelSoundEnabled = [true, false, false];
			state.channelEnvelopeEnabled = [false, false, false];
			state.channelPatternVolumes = [15, 15, 15];
			state.channelInstrumentVolumes = [15, 0, 0];
			state.channelAmplitudeSliding = [0, 0, 0];
			state.instrumentPositions = [0, 0, 0];
			state.channelTimerPositions = [0, 0, 0];
			state.channelOnOffCounter = [0, 0, 0];
			state.envelopeOnOffCounter = 0;
			state.envelopeEffectTable = -1;
			state.channelCurrentNotes = [0, 0, 0];
			state.channelToneAccumulator = [0, 0, 0];
			state.channelNoiseAccumulator = [0, 0, 0];
			state.channelEnvelopeAccumulator = [0, 0, 0];
			state.channelTimerPwmSweep = [-1, -1, -1];
			state.channelTimerEffectReset = [false, false, false];

			const registerState = {
				channels: [
					{
						tone: 500,
						volume: 15,
						mixer: { tone: true, noise: false, envelope: false },
						timerEffects: undefined
					},
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } }
				],
				noise: 0,
				envelopePeriod: 0,
				envelopeShape: 0,
				forceEnvelopeShapeWrite: false
			};

			driver._processEnvelope(
				state,
				0,
				{ envelopeShape: 0 },
				{ envelopeValue: 93 },
				registerState
			);
			driver.processInstruments(state, registerState);

			expect(state.channelEnvelopeEnabled[0]).toBe(true);
			expect(registerState.channels[0].mixer.envelope).toBe(true);
			expect(registerState.channels[0].volume & 16).toBe(16);
			expect(registerState.envelopePeriod).toBe(93);
			expect(registerState.envelopeShape).toBe(0);
			expect(registerState.forceEnvelopeShapeWrite).toBe(false);
			expect(registerState.channels[0].timerEffects.syncbuzzer.enabled).toBe(true);
			expect(registerState.channels[0].timerEffects.syncbuzzer.waveform).toEqual([13, 0]);
		});

		it('starts syncbuzzer from the mixer shape when the pattern shape is empty', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			state.setInstruments(
				legacyInstruments([
					{
						id: '01',
						rows: [
							{
								tone: true,
								volume: 15,
								noise: false,
								envelope: true,
								envelopeShape: 8
							}
						],
						loop: 0,
						timerRows: [{ syncbuzzer: true, timerWaveform: [15, 0], detune: 1 }]
					}
				])
			);
			state.setTuningTable([500]);
			state.channelInstruments = [0, -1, -1];
			state.channelMuted = [false, false, false];
			state.channelSoundEnabled = [true, false, false];
			state.channelEnvelopeEnabled = [false, false, false];
			state.channelPatternVolumes = [15, 15, 15];
			state.channelInstrumentVolumes = [15, 0, 0];
			state.channelAmplitudeSliding = [0, 0, 0];
			state.instrumentPositions = [0, 0, 0];
			state.channelTimerPositions = [0, 0, 0];
			state.channelOnOffCounter = [0, 0, 0];
			state.envelopeOnOffCounter = 0;
			state.envelopeEffectTable = -1;
			state.channelCurrentNotes = [0, 0, 0];
			state.channelToneAccumulator = [0, 0, 0];
			state.channelNoiseAccumulator = [0, 0, 0];
			state.channelEnvelopeAccumulator = [0, 0, 0];
			state.channelTimerPwmSweep = [-1, -1, -1];
			state.channelTimerEffectReset = [false, false, false];

			const registerState = {
				channels: [
					{
						tone: 500,
						volume: 15,
						mixer: { tone: true, noise: false, envelope: false },
						timerEffects: undefined
					},
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } }
				],
				noise: 0,
				envelopePeriod: 23,
				envelopeShape: 0,
				forceEnvelopeShapeWrite: false
			};

			driver._processEnvelope(
				state,
				0,
				{ envelopeShape: 0 },
				{ envelopeValue: 23 },
				registerState
			);
			driver.processInstruments(state, registerState);

			expect(state.channelEnvelopeEnabled[0]).toBe(true);
			expect(registerState.channels[0].mixer.envelope).toBe(true);
			expect(registerState.channels[0].mixer.tone).toBe(true);
			expect(registerState.channels[0].volume & 16).toBe(16);
			expect(registerState.envelopeShape).toBe(0);
			expect(registerState.forceEnvelopeShapeWrite).toBe(false);
			expect(registerState.channels[0].timerEffects.syncbuzzer.enabled).toBe(true);
			expect(registerState.channels[0].timerEffects.syncbuzzer.waveform).toEqual([15, 8]);
		});

		it('fills syncbuzzer zero steps from the mixer shape before the pattern shape', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			state.setInstruments(
				legacyInstruments([
					{
						id: '01',
						rows: [
							{
								tone: true,
								volume: 15,
								noise: false,
								envelope: true,
								envelopeShape: 4
							}
						],
						loop: 0,
						timerRows: [{ syncbuzzer: true, timerWaveform: [0, 8, 0, 8] }]
					}
				])
			);
			state.setTuningTable([500]);
			state.channelInstruments = [0, -1, -1];
			state.channelMuted = [false, false, false];
			state.channelSoundEnabled = [true, false, false];
			state.channelEnvelopeEnabled = [true, false, false];
			state.channelPatternVolumes = [15, 15, 15];
			state.channelInstrumentVolumes = [15, 0, 0];
			state.channelAmplitudeSliding = [0, 0, 0];
			state.instrumentPositions = [0, 0, 0];
			state.channelTimerPositions = [0, 0, 0];
			state.channelOnOffCounter = [0, 0, 0];
			state.envelopeOnOffCounter = 0;
			state.envelopeEffectTable = -1;
			state.channelPatternEnvelopeShapes = [12, 0, 0];
			state.channelCurrentNotes = [0, 0, 0];
			state.channelToneAccumulator = [0, 0, 0];
			state.channelNoiseAccumulator = [0, 0, 0];
			state.channelEnvelopeAccumulator = [0, 0, 0];
			state.channelTimerPwmSweep = [-1, -1, -1];
			state.channelTimerEffectReset = [false, false, false];

			const registerState = {
				channels: [
					{
						tone: 500,
						volume: 15,
						mixer: { tone: true, noise: false, envelope: true },
						timerEffects: undefined
					},
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } }
				],
				noise: 0,
				envelopePeriod: 0,
				envelopeShape: 0,
				forceEnvelopeShapeWrite: false
			};

			driver.processInstruments(state, registerState);

			expect(registerState.channels[0].timerEffects.syncbuzzer.waveform).toEqual([
				4, 8, 4, 8
			]);
			expect(registerState.envelopeShape).toBe(0);
		});

		it('replaces syncbuzzer zero steps with pattern shape without writing pattern shape first', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			state.setInstruments(legacyInstruments([createSyncbuzzerInstrument([0, 8, 0, 8])]));
			state.setTuningTable([500]);
			state.channelInstruments = [0, -1, -1];
			state.channelMuted = [false, false, false];
			state.channelSoundEnabled = [true, false, false];
			state.channelEnvelopeEnabled = [true, false, false];
			state.channelPatternVolumes = [15, 15, 15];
			state.channelInstrumentVolumes = [15, 0, 0];
			state.channelAmplitudeSliding = [0, 0, 0];
			state.instrumentPositions = [0, 0, 0];
			state.channelTimerPositions = [0, 0, 0];
			state.channelOnOffCounter = [0, 0, 0];
			state.envelopeOnOffCounter = 0;
			state.envelopeEffectTable = -1;
			state.channelPatternEnvelopeShapes = [12, 0, 0];
			state.channelCurrentNotes = [0, 0, 0];
			state.channelToneAccumulator = [0, 0, 0];
			state.channelNoiseAccumulator = [0, 0, 0];
			state.channelEnvelopeAccumulator = [0, 0, 0];
			state.channelTimerPwmSweep = [-1, -1, -1];
			state.channelTimerEffectReset = [false, false, false];

			const registerState = {
				channels: [
					{
						tone: 500,
						volume: 15,
						mixer: { tone: true, noise: false, envelope: true },
						timerEffects: undefined
					},
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } }
				],
				noise: 0,
				envelopePeriod: 0,
				envelopeShape: 0,
				forceEnvelopeShapeWrite: false
			};

			driver.processInstruments(state, registerState);

			expect(registerState.forceEnvelopeShapeWrite).toBe(false);
			expect(registerState.channels[0].timerEffects.syncbuzzer.waveform).toEqual([
				12, 8, 12, 8
			]);
		});

		it('still writes pattern envelope shape when syncbuzzer is not active', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			state.setInstruments(
				legacyInstruments([
					{
						id: '01',
						rows: [{ tone: true, volume: 15, noise: false, envelope: true }],
						loop: 0,
						timerRows: [{ syncbuzzer: false }]
					}
				])
			);
			state.channelInstruments = [0, -1, -1];
			state.channelMuted = [false, false, false];
			state.envelopeOnOffCounter = 0;

			const registerState = {
				channels: [
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } }
				],
				noise: 0,
				envelopePeriod: 0,
				envelopeShape: 0,
				forceEnvelopeShapeWrite: false
			};

			driver._processEnvelope(
				state,
				0,
				{ envelopeShape: 12 },
				{ envelopeValue: null },
				registerState
			);

			expect(registerState.envelopeShape).toBe(12);
			expect(registerState.forceEnvelopeShapeWrite).toBe(true);
		});

		it('uses pattern envelope shape for EA when syncbuzzer owns R13 writes', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			state.setTuningTable([600, 700, 800]);
			state.setInstruments(
				legacyInstruments([
					{
						id: '01',
						rows: [{ tone: true, volume: 15, noise: false, envelope: true }],
						loop: 0,
						timerRows: [{ syncbuzzer: true, timerWaveform: [9, 13] }]
					}
				])
			);
			state.channelInstruments = [0, -1, -1];
			state.channelMuted = [false, false, false];
			state.channelSoundEnabled = [true, false, false];
			state.channelEnvelopeEnabled = [true, false, false];
			state.channelBaseNotes = [0, 0, 0];
			state.channelCurrentNotes = [0, 0, 0];
			state.autoEnvelopeActive = true;
			state.autoEnvelopeNumerator = 3;
			state.autoEnvelopeDenominator = 2;
			state.channelPatternEnvelopeShapes = [12, 0, 0];

			const registerState = {
				channels: [
					{ tone: 600, volume: 15, mixer: { tone: true, noise: false, envelope: true } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } }
				],
				noise: 0,
				envelopePeriod: 0,
				envelopeShape: 0,
				forceEnvelopeShapeWrite: false
			};

			driver.processAutoEnvelope(state, registerState);

			expect(state.envelopeBaseValue).toBe(Math.round((600 * 3) / (2 * 16)));
		});
	});

	describe('timer PWM E1/E2/E3 overrides', () => {
		function createSidPwmState() {
			const state = new AyumiState();
			state.setInstruments(
				legacyInstruments([
					{
						id: '01',
						rows: [{ tone: true, volume: 15, noise: false, envelope: false }],
						loop: 0,
						timerRows: [{ sid: true, timerWaveform: [15, 0] }],
						timerPwmDuty: 50,
						timerPwmSweepMin: 0,
						timerPwmSweep: 0
					}
				])
			);
			state.setTuningTable([100]);
			state.channelInstruments = [0, -1, -1];
			state.channelMuted = [false, false, false];
			state.channelSoundEnabled = [true, false, false];
			state.channelEnvelopeEnabled = [false, false, false];
			state.channelPatternVolumes = [15, 15, 15];
			state.channelInstrumentVolumes = [15, 0, 0];
			state.channelAmplitudeSliding = [0, 0, 0];
			state.instrumentPositions = [0, 0, 0];
			state.channelTimerPositions = [0, 0, 0];
			state.channelOnOffCounter = [0, 0, 0];
			state.envelopeOnOffCounter = 0;
			state.envelopeEffectTable = -1;
			state.channelCurrentNotes = [0, 0, 0];
			state.channelToneAccumulator = [0, 0, 0];
			state.channelNoiseAccumulator = [0, 0, 0];
			state.channelEnvelopeAccumulator = [0, 0, 0];
			state.channelTimerPwmSweep = [-1, -1, -1];
			state.channelTimerEffectReset = [false, false, false];
			return state;
		}

		function createRegisterState() {
			return {
				channels: [
					{
						tone: 100,
						volume: 15,
						mixer: { tone: true, noise: false, envelope: false },
						timerEffects: undefined
					},
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } },
					{ tone: 0, volume: 0, mixer: { tone: false, noise: false, envelope: false } }
				],
				noise: 0,
				envelopePeriod: 0,
				envelopeShape: 0,
				forceEnvelopeShapeWrite: false
			};
		}

		it('E2 sets static pulse width when sweep is 0', () => {
			const driver = new AYAudioDriver();
			const state = createSidPwmState();
			const registerState = createRegisterState();
			const emptyRow = { note: { name: 0, octave: 0 }, effects: [null] };
			const pattern = {
				channels: [
					{
						rows: [
							{
								note: { name: 0, octave: 0 },
								effects: [{ effect: 'E'.charCodeAt(0), delay: 2, parameter: 0x9e }]
							}
						]
					},
					{ rows: [emptyRow] },
					{ rows: [emptyRow] }
				]
			};

			driver.processPatternRow(state, pattern, 0, { noiseValue: null }, registerState);
			driver.processInstruments(state, registerState);

			const sid = registerState.channels[0].timerEffects.sid;
			expect(sid.enabled).toBe(true);
			expect(sid.pwmMode).toBe(2);
			expect(sid.period).toBe(125);
			expect(sid.periodLow).toBe(77);
		});

		it('resets PWM overrides on new note', () => {
			const driver = new AYAudioDriver();
			const state = createSidPwmState();
			const registerState = createRegisterState();
			const emptyRow = { note: { name: 0, octave: 0 }, effects: [null] };

			driver.processPatternRow(
				state,
				{
					channels: [
						{
							rows: [
								{
									note: { name: 0, octave: 0 },
									effects: [
										{ effect: 'E'.charCodeAt(0), delay: 2, parameter: 0xff }
									]
								}
							]
						},
						{ rows: [emptyRow] },
						{ rows: [emptyRow] }
					]
				},
				0,
				{ noiseValue: null },
				registerState
			);
			expect(state.channelTimerPwmDutyOverride[0]).toBe(100);

			driver.processPatternRow(
				state,
				{
					channels: [
						{
							rows: [
								{
									note: { name: 2, octave: 1 },
									effects: [null]
								}
							]
						},
						{ rows: [emptyRow] },
						{ rows: [emptyRow] }
					]
				},
				0,
				{ noiseValue: null },
				registerState
			);
			expect(state.channelTimerPwmDutyOverride[0]).toBe(-1);
		});

		it('applies PWM override on the same row as a new note', () => {
			const driver = new AYAudioDriver();
			const state = createSidPwmState();
			const registerState = createRegisterState();
			const emptyRow = { note: { name: 0, octave: 0 }, effects: [null] };

			state.channelTimerPwmDutyOverride[0] = 40;

			driver.processPatternRow(
				state,
				{
					channels: [
						{
							rows: [
								{
									note: { name: 2, octave: 1 },
									effects: [
										{ effect: 'E'.charCodeAt(0), delay: 2, parameter: 0xff }
									]
								}
							]
						},
						{ rows: [emptyRow] },
						{ rows: [emptyRow] }
					]
				},
				0,
				{ noiseValue: null },
				registerState
			);
			expect(state.channelTimerPwmDutyOverride[0]).toBe(100);
		});

		it('resets PWM overrides on note off', () => {
			const driver = new AYAudioDriver();
			const state = createSidPwmState();
			const registerState = createRegisterState();
			const emptyRow = { note: { name: 0, octave: 0 }, effects: [null] };

			driver.processPatternRow(
				state,
				{
					channels: [
						{
							rows: [
								{
									note: { name: 0, octave: 0 },
									effects: [
										{ effect: 'E'.charCodeAt(0), delay: 2, parameter: 0xff }
									]
								}
							]
						},
						{ rows: [emptyRow] },
						{ rows: [emptyRow] }
					]
				},
				0,
				{ noiseValue: null },
				registerState
			);
			expect(state.channelTimerPwmDutyOverride[0]).toBe(100);

			driver.processPatternRow(
				state,
				{
					channels: [
						{
							rows: [
								{
									note: { name: 1, octave: 0 },
									effects: [null]
								}
							]
						},
						{ rows: [emptyRow] },
						{ rows: [emptyRow] }
					]
				},
				0,
				{ noiseValue: null },
				registerState
			);
			expect(state.channelTimerPwmDutyOverride[0]).toBe(-1);
		});
	});

	describe('envelope on/off with one nibble', () => {
		it('6.60 holds the envelope off after the on ticks', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			driver._initEnvelopeOnOff(state, { parameter: 0x60 }, false);
			expect(driver.envelopeOffPhase(state)).toBe(false);
			for (let tick = 0; tick < 6; tick++) driver.processEnvelopeOnOff(state);
			expect(state.envelopeOnOffCounter).toBe(0);
			expect(driver.envelopeOffPhase(state)).toBe(true);
			driver.processEnvelopeOnOff(state);
			expect(driver.envelopeOffPhase(state)).toBe(true);
		});

		it('6.06 holds the envelope off, then leaves it on', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			driver._initEnvelopeOnOff(state, { parameter: 0x06 }, false);
			expect(driver.envelopeOffPhase(state)).toBe(true);
			for (let tick = 0; tick < 5; tick++) driver.processEnvelopeOnOff(state);
			expect(driver.envelopeOffPhase(state)).toBe(true);
			driver.processEnvelopeOnOff(state);
			expect(state.envelopeOnOffEnabled).toBe(true);
			expect(driver.envelopeOffPhase(state)).toBe(false);
		});

		it('a new envelope period clears a held off phase', () => {
			const driver = new AYAudioDriver();
			const state = new AyumiState();
			driver._initEnvelopeOnOff(state, { parameter: 0x60 }, false);
			for (let tick = 0; tick < 6; tick++) driver.processEnvelopeOnOff(state);
			driver._resetAllEnvelopeEffects(state);
			expect(driver.envelopeOffPhase(state)).toBe(false);
		});
	});
});
