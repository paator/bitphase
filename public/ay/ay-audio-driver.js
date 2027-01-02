import AYChipRegisterState from './ay-chip-register-state.js';
import EffectAlgorithms from '../tracker/effect-algorithms.js';
import { PT3VolumeTable } from '../tracker/pt3-volume-table.js';
import { noteIndexOf, tuningValueAt } from '../tracker/tracker-notes.js';
import { effectiveAyTone, fitAyTone } from './ay-tone.js';
import { sampleAyMixerRow, sampleAyTimerRow } from './ay-worklet-macros.js';
import {
	assignPatternRowInstrument,
	channelHasAssignedInstrument,
	channelInstrumentReleaseTick,
	clearChannelInstrumentRelease,
	getChannelInstrument,
	isChannelOnOffHalted,
	NOTE_RELEASE,
	processChannelOnOffCounters,
	releaseChannelInstrument
} from '../tracker/tracker-instrument-channel.js';
import {
	normalizeAyInstrumentFields,
	getAySidBaseVolume,
	computeTimerEffectPeriod,
	computeTimerPwmPeriods,
	effectiveRowDetune,
	effectiveRowToneDetune,
	effectiveRowTimerWaveform,
	effectiveRowFmWaveform,
	effectiveRowFmWaveformLoop,
	effectiveRowEnvFmWaveform,
	effectiveRowEnvFmWaveformLoop,
	resolveAyFmOffsetMode,
	resolveAyEnvFmOffsetMode,
	effectiveRowTimerWaveformLoop,
	effectiveRowTimerPwmDuty,
	effectiveRowTimerPwmSweep,
	effectiveRowTimerPwmSweepMin,
	rowSupportsSidTimerPwm,
	rowSupportsSyncbuzzerTimerPwm,
	rowSupportsFmTimerPwm,
	rowSupportsEnvFmTimerPwm,
	rowSupportsTimerPwm,
	rowUsesSyncbuzzerPwmDuty,
	resolveSyncbuzzerWaveform,
	isPatternEnvelopeShapeSet,
	advanceTimerPwmSweep,
	DEFAULT_AY_TIMER_PWM_DUTY
} from './ay-instrument-utils.js';
import {
	instrumentHasSample,
	computeSampleSidPeriod,
	resolveSamplePlaybackRate,
	advanceSamplePosition,
	resetChannelSamplePlayback,
	clampSamplePlaybackPosition
} from './ay-sample-playback.js';
import {
	isAyAutoEnvelopeEffect,
	advanceAyTimerPwmTables,
	processAyTimerPwmEffect,
	resetAyChannelTimerPwmOverrides,
	resolveChannelTimerPwmDuty,
	resolveChannelTimerPwmSweep,
	resolveChannelTimerPwmSweepMin,
	resolveChannelTimerPwmSweepShape,
	resolveChannelTimerPwmSweepStartPhase
} from './ay-timer-pwm-effect.js';
import {
	TIMER_EFFECT_KIND_VOLUME,
	createDefaultTimerEffect,
	createDefaultChannelTimerEffects,
	createVolumeTimerEffect,
	createEnvelopeShapeTimerEffect,
	createToneTimerEffect,
	createEnvelopePeriodTimerEffect,
	ensureChannelTimerEffects,
	disableAllChannelTimerEffects,
	disableTimerEffect
} from './ay-timer-effect-constants.js';
import {
	advanceAyAutoEnvelopeTable,
	advanceAyMixerTables,
	applyAyMixerCommand,
	clearAyAutoEnvelopeTable,
	startAyAutoEnvelopeTable
} from './ay-effect-tables.js';

const CHIP_EFFECT = 'E'.charCodeAt(0);
const MIXER_SUBCOMMAND = 6;
const MIXER_FOLLOW_INSTRUMENT = 8;

const PT3_PAST_SAMPLE_END = -1;

function pt3SampleLength(instrument) {
	return instrument?.macros?.volume?.values.length ?? 1;
}

class AYAudioDriver {
	constructor(channelCount = 3) {
		this.channelMixerState = [];
		for (let i = 0; i < channelCount; i++) {
			this.channelMixerState.push({ tone: false, noise: false, envelope: false });
		}
	}

	resetChannelMixerState() {
		for (let i = 0; i < this.channelMixerState.length; i++) {
			this.channelMixerState[i] = { tone: false, noise: false, envelope: false };
		}
	}

	resizeChannels(newCount) {
		while (this.channelMixerState.length < newCount) {
			this.channelMixerState.push({ tone: false, noise: false, envelope: false });
		}
		if (this.channelMixerState.length > newCount) {
			this.channelMixerState.length = newCount;
		}
	}

	resolveTimerRowPlayback(_instrument) {
		return {
			timerRowsLength: 1,
			timerLoop: 0
		};
	}

	isSyncbuzzerEnvelopeShapeSource(state, channelIndex) {
		const instrumentIndex = state.channelInstruments[channelIndex];
		if (instrumentIndex < 0) {
			return false;
		}
		const instrument = state.instruments[instrumentIndex];
		if (!instrument) {
			return false;
		}
		const releaseTick = channelInstrumentReleaseTick(state, channelIndex);
		const timerRow = sampleAyTimerRow(
			instrument,
			state.instrumentPositions[channelIndex],
			releaseTick
		);
		if (!timerRow?.syncbuzzer) {
			return false;
		}
		const instrumentRow = sampleAyMixerRow(
			instrument,
			state.instrumentPositions[channelIndex],
			releaseTick
		);
		return !!instrumentRow?.envelope;
	}

	patternEnvelopeShapeForSyncbuzzer(state, channelIndex) {
		const current = state.channelPatternEnvelopeShapes?.[channelIndex] ?? 0;
		if (current !== 0) return current;
		return state.channelEnvelopeColumnShape?.[channelIndex] ?? 0;
	}

	syncbuzzerHasExplicitShape(state, channelIndex) {
		if (!this.isSyncbuzzerEnvelopeShapeSource(state, channelIndex)) return false;
		const instrument = state.instruments[state.channelInstruments[channelIndex]];
		const timerRow = sampleAyTimerRow(
			instrument,
			state.instrumentPositions[channelIndex],
			channelInstrumentReleaseTick(state, channelIndex)
		);
		return effectiveRowTimerWaveform(timerRow).some((step) => isPatternEnvelopeShapeSet(step));
	}

	syncbuzzerOutranksPatternEnvelopeOff(state, channelIndex) {
		if (this.syncbuzzerHasExplicitShape(state, channelIndex)) return true;
		return (
			this.isSyncbuzzerEnvelopeShapeSource(state, channelIndex) &&
			isPatternEnvelopeShapeSet(this.instrumentEnvelopeShape(state, channelIndex))
		);
	}

	advanceChannelInstrumentRows(state, channelIndex, _timerRowsLength, _timerLoop, onOffHalted) {
		if (onOffHalted) {
			return;
		}
		state.instrumentPositions[channelIndex] = (state.instrumentPositions[channelIndex] | 0) + 1;
	}

	calculateVolume(
		patternVolume,
		instrumentVolume,
		amplitudeSliding,
		instrumentEnvelopeEnabled,
		channelEnvelopeEnabled,
		channelMuted,
		envelopeDisabledByOnOff
	) {
		if (channelMuted) {
			return 0;
		}

		let vol = instrumentVolume + amplitudeSliding;
		if (vol < 0) vol = 0;
		if (vol > 15) vol = 15;

		let finalVolume = PT3VolumeTable[patternVolume][vol];

		if (instrumentEnvelopeEnabled && channelEnvelopeEnabled && !envelopeDisabledByOnOff) {
			finalVolume = finalVolume | 16;
		}

		return finalVolume;
	}

	resetInstrumentAccumulators(state, channelIndex, options = {}) {
		state.channelToneAccumulator[channelIndex] = 0;
		state.channelNoiseAccumulator[channelIndex] = 0;
		state.channelEnvelopeAccumulator[channelIndex] = 0;
		state.channelAmplitudeSliding[channelIndex] = 0;
		if (!options.preserveTimerPwmSweep && state.channelTimerPwmSweep) {
			state.channelTimerPwmSweep[channelIndex] = -1;
		}
		if (state.channelTimerEffectReset) {
			const hasActiveSlide =
				state.channelSlideStep && state.channelSlideStep[channelIndex] !== 0;
			const hasActivePortamento =
				state.channelPortamentoActive && state.channelPortamentoActive[channelIndex];
			if (!hasActiveSlide && !hasActivePortamento && !options.preserveTimerPwmSweep) {
				state.channelTimerEffectReset[channelIndex] = true;
			}
		}
		if (state.channelToneSliding) {
			const hasActiveSlide =
				state.channelSlideStep && state.channelSlideStep[channelIndex] !== 0;
			const hasActivePortamento =
				state.channelPortamentoActive && state.channelPortamentoActive[channelIndex];
			if (!hasActiveSlide && !hasActivePortamento) {
				state.channelToneSliding[channelIndex] = 0;
			}
		}
		if (state.channelVibratoSliding) {
			state.channelVibratoSliding[channelIndex] = 0;
		}
	}

	_storeSourceMask(state, channelIndex, row) {
		const effects = row?.effects;
		if (!effects || !state.channelSourceMask) return;
		for (const effect of effects) {
			if (!effect || effect.effect !== CHIP_EFFECT || effect.delay !== MIXER_SUBCOMMAND)
				continue;
			applyAyMixerCommand(state, channelIndex, effect, MIXER_FOLLOW_INSTRUMENT);
		}
	}

	_applySourceMask(state, registerState, channelIndex) {
		const mask = state.channelSourceMask?.[channelIndex];
		if (mask === null || mask === undefined || mask >= MIXER_FOLLOW_INSTRUMENT) return;
		const tone = (mask & 1) !== 0;
		const noise = (mask & 2) !== 0;
		const envelope =
			(mask & 4) !== 0 &&
			!!state.channelEnvelopeEnabled?.[channelIndex] &&
			!this.envelopeOffPhase(state);
		const channel = registerState.channels[channelIndex];
		channel.mixer.tone = tone;
		channel.mixer.noise = noise;
		channel.mixer.envelope = envelope;
		const mixer = this.channelMixerState[channelIndex];
		if (mixer) {
			mixer.tone = tone;
			mixer.noise = noise;
			mixer.envelope = envelope;
		}
		if (envelope) channel.volume |= 16;
		else channel.volume &= 15;
	}

	resolveInstrumentPosition(state, channelIndex, position) {
		if (!state.pt3Mode) return position;
		const { instrument } = getChannelInstrument(state, channelIndex);
		return position < pt3SampleLength(instrument) ? position : PT3_PAST_SAMPLE_END;
	}

	resolvePatternTable(state, row) {
		if (!state.pt3Mode || row.table > 0) return row.table;
		return row.envelopeShape > 0 ? -1 : 0;
	}

	_startsPt3Envelope(state, channelIndex, row) {
		return (
			state.pt3Mode &&
			!state.channelMuted[channelIndex] &&
			!row?.holdPlayback &&
			isPatternEnvelopeShapeSet(row?.envelopeShape)
		);
	}

	processPatternRow(state, pattern, rowIndex, patternRow, registerState) {
		const noise = patternRow.noiseValue;
		if (state.pt3Mode) {
			state.noiseBaseValue = noise > 0 ? noise : 0;
			state.noisePreviousValue = 0;
		} else if (noise == null || noise === 0) {
			state.noiseBaseValue = state.noisePreviousValue;
		} else {
			state.noiseBaseValue = noise === -1 ? 0 : noise;
			state.noisePreviousValue = state.noiseBaseValue;
		}

		state.noiseAddValue = 0;
		state.envelopeAddValue = 0;

		const legacySlide =
			state.pt3Mode &&
			(patternRow.envelopeEffect?.effect === EffectAlgorithms.SLIDE_UP ||
				patternRow.envelopeEffect?.effect === EffectAlgorithms.SLIDE_DOWN);
		const columnSlide = legacySlide ? patternRow.envelopeEffect : null;
		let envelopeSlide = columnSlide;
		const channelPatternRow = legacySlide
			? { ...patternRow, envelopeEffect: null }
			: patternRow;
		for (let channelIndex = 0; channelIndex < pattern.channels.length; channelIndex++) {
			const channel = pattern.channels[channelIndex];
			const row = channel.rows[rowIndex];
			if (this._startsPt3Envelope(state, channelIndex, row)) envelopeSlide = columnSlide;
			for (const effect of row?.effects ?? []) {
				if (
					effect?.effect === EffectAlgorithms.ENVELOPE_SLIDE_UP ||
					effect?.effect === EffectAlgorithms.ENVELOPE_SLIDE_DOWN
				) {
					envelopeSlide = {
						...effect,
						effect:
							effect.effect === EffectAlgorithms.ENVELOPE_SLIDE_UP
								? EffectAlgorithms.SLIDE_UP
								: EffectAlgorithms.SLIDE_DOWN
					};
				}
			}
			if (state.channelMuted[channelIndex]) {
				this._storeSourceMask(state, channelIndex, row);
				registerState.channels[channelIndex].volume = 0;
				registerState.channels[channelIndex].mixer = {
					tone: false,
					noise: false,
					envelope: false
				};
				continue;
			}
			if (row?.holdPlayback) {
				this._storeSourceMask(state, channelIndex, row);
				this._processEnvelope(state, channelIndex, row, channelPatternRow, registerState);
				continue;
			}
			this.applyChannelRow(state, channelIndex, row, registerState, channelPatternRow);
		}
		if (envelopeSlide) {
			this._processEnvelopeEffects(state, 0, null, { envelopeEffect: envelopeSlide });
		}
	}

	applyChannelRow(state, channelIndex, row, registerState, patternRow = null) {
		if (!row || state.channelMuted?.[channelIndex]) return;
		this._storeSourceMask(state, channelIndex, row);
		this._processNote(state, channelIndex, row, registerState);
		this._processInstrument(state, channelIndex, row);
		if (row.note?.name === NOTE_RELEASE) {
			releaseChannelInstrument(state, channelIndex);
		}
		this._applySamplePosition(state, channelIndex, row);
		processAyTimerPwmEffect(state, channelIndex, row);
		const envelopeRow = patternRow ?? { envelopeValue: null, envelopeEffect: null };
		this._processEnvelope(state, channelIndex, row, envelopeRow, registerState, {
			value: patternRow != null,
			effects: patternRow != null
		});
	}

	_applySamplePosition(state, channelIndex, row) {
		const effects = row.effects;
		if (!effects) return;
		for (const effect of effects) {
			if (effect?.effect !== EffectAlgorithms.SAMPLE_POSITION) {
				continue;
			}
			const instrumentIndex = state.channelInstruments[channelIndex];
			const instrument = instrumentIndex >= 0 ? state.instruments[instrumentIndex] : null;
			if (!instrumentHasSample(instrument)) {
				continue;
			}
			if (state.channelSamplePositions) {
				state.channelSamplePositions[channelIndex] = clampSamplePlaybackPosition(
					instrument,
					effect.parameter & 0xffffff
				);
				if (state.channelSamplePhase) {
					state.channelSamplePhase[channelIndex] = 0;
				}
			}
		}
	}

	_processNote(state, channelIndex, row, registerState) {
		if (state.channelMuted[channelIndex]) return;

		const preserveTimerPwmSweep = this.shouldPreserveTimerPwmSweep(state, channelIndex, row);
		const preserveSamplePlayback = this.shouldPreserveSamplePlayback(state, channelIndex, row);

		if (row.note.name === NOTE_RELEASE) {
			return;
		}

		if (row.note.name === 1) {
			clearChannelInstrumentRelease(state, channelIndex);
			state.channelSoundEnabled[channelIndex] = false;
			registerState.channels[channelIndex].tone = 0;
			const preserveTimerPwmSweep = this.shouldPreserveTimerPwmSweep(
				state,
				channelIndex,
				row
			);
			this.resetInstrumentAccumulators(state, channelIndex, { preserveTimerPwmSweep });
			resetAyChannelTimerPwmOverrides(state, channelIndex);
			state.instrumentPositions[channelIndex] = 0;
			if (state.channelTimerPositions) {
				state.channelTimerPositions[channelIndex] = 0;
			}
			const offInstrumentIndex = state.channelInstruments[channelIndex];
			const offInstrument =
				offInstrumentIndex >= 0 ? state.instruments[offInstrumentIndex] : null;
			if (instrumentHasSample(offInstrument)) {
				resetChannelSamplePlayback(state, channelIndex, offInstrument);
			} else if (state.channelSamplePositions) {
				state.channelSamplePositions[channelIndex] = 0;
			}
			if (state.channelSamplePhase) {
				state.channelSamplePhase[channelIndex] = 0;
			}
		} else if (row.note.name !== 0) {
			clearChannelInstrumentRelease(state, channelIndex);
			state.channelSoundEnabled[channelIndex] = true;
			const regValue = tuningValueAt(
				state,
				channelIndex,
				noteIndexOf(row.note, state.lowestOctave)
			);
			if (regValue !== null) {
				registerState.channels[channelIndex].tone = regValue;
			}
			const instrumentIndex = state.channelInstruments[channelIndex];
			const instrument = instrumentIndex >= 0 ? state.instruments[instrumentIndex] : null;
			if (
				state.instrumentPositions &&
				!(preserveSamplePlayback && instrumentHasSample(instrument))
			) {
				state.instrumentPositions[channelIndex] = 0;
				if (state.channelTimerPositions) {
					state.channelTimerPositions[channelIndex] = 0;
				}
			}
			if (!preserveSamplePlayback) {
				if (instrumentHasSample(instrument)) {
					resetChannelSamplePlayback(state, channelIndex, instrument);
				} else if (state.channelSamplePositions) {
					state.channelSamplePositions[channelIndex] = 0;
				}
				if (state.channelSamplePhase) {
					state.channelSamplePhase[channelIndex] = 0;
				}
			}
			this.resetInstrumentAccumulators(state, channelIndex, { preserveTimerPwmSweep });
			resetAyChannelTimerPwmOverrides(state, channelIndex);
		}
	}

	_ignoresInstrument(state, row) {
		return state.pt3Mode && !row.restoresPlayback && !row.note?.name;
	}

	_processInstrument(state, channelIndex, row) {
		if (this._ignoresInstrument(state, row)) return;
		const assignment = assignPatternRowInstrument(state, channelIndex, row);
		if (!assignment.changed) return;
		if (!assignment.assigned) return;

		const instrument = assignment.instrument;
		const preserveSamplePlayback = this.shouldPreserveSamplePlayback(state, channelIndex, row);
		if (!(preserveSamplePlayback && instrumentHasSample(instrument))) {
			state.instrumentPositions[channelIndex] = 0;
			if (state.channelTimerPositions) {
				state.channelTimerPositions[channelIndex] = 0;
			}
		}
		if (instrumentHasSample(instrument) && !preserveSamplePlayback) {
			resetChannelSamplePlayback(state, channelIndex, instrument);
		}
		const preserveTimerPwmSweep = this.shouldPreserveTimerPwmSweep(state, channelIndex, row);
		this.resetInstrumentAccumulators(state, channelIndex, { preserveTimerPwmSweep });
	}

	rowHasPortamentoCommand(row) {
		return (
			row.effects?.some(
				(effect) => effect && effect.effect === EffectAlgorithms.PORTAMENTO
			) ?? false
		);
	}

	resolveInstrumentIndexForPreserve(state, channelIndex, row) {
		if (row?.instrument > 0) {
			const nextIndex = state.instrumentIdToIndex?.get(row.instrument);
			if (nextIndex !== undefined) {
				return nextIndex;
			}
		}
		return state.channelInstruments?.[channelIndex];
	}

	instrumentPreserveTimerPwmSweepOnNewNote(state, instrumentIndex) {
		if (instrumentIndex === undefined || instrumentIndex < 0) {
			return false;
		}
		const instrument = state.instruments?.[instrumentIndex];
		if (!instrument) {
			return false;
		}
		return normalizeAyInstrumentFields(instrument).timerPwmPreserveOnNewNote === true;
	}

	resolveInstrumentAyFields(state, instrumentIndex) {
		if (instrumentIndex === undefined || instrumentIndex < 0) {
			return null;
		}
		const instrument = state.instruments?.[instrumentIndex];
		if (!instrument) {
			return null;
		}
		return normalizeAyInstrumentFields(instrument);
	}

	shouldPreserveSamplePlayback(state, channelIndex, row) {
		if (this.rowHasPortamentoCommand(row)) {
			return true;
		}
		return state.channelPortamentoActive?.[channelIndex] ?? false;
	}

	shouldPreserveTimerPwmSweep(state, channelIndex, row) {
		if (this.shouldPreserveSamplePlayback(state, channelIndex, row)) {
			return true;
		}
		const instrumentIndex = this.resolveInstrumentIndexForPreserve(state, channelIndex, row);
		return this.instrumentPreserveTimerPwmSweepOnNewNote(state, instrumentIndex);
	}

	readPatternRowDelay(patternRow) {
		const effect = patternRow?.envelopeEffect;
		if (!effect || effect.effect !== EffectAlgorithms.NOTE_DELAY) return null;
		const ticks = effect.parameter ?? 0;
		if (!(ticks > 0)) return null;
		return {
			ticks: ticks & 0xff,
			payload: patternRow.envelopeValue,
			patternRow: {
				...patternRow,
				envelopeValue: undefined,
				envelopeEffect: null
			}
		};
	}

	applyPatternRowDelay(state, registerState, envelopeValue) {
		const patternRow = { envelopeValue, envelopeEffect: null };
		const channelCount = state.channelInstruments?.length ?? 0;
		for (let channelIndex = 0; channelIndex < channelCount; channelIndex++) {
			this._processEnvelope(
				state,
				channelIndex,
				{ envelopeShape: 0 },
				patternRow,
				registerState
			);
		}
	}

	patternRowMarksSongEnd(patternRow) {
		const effect = patternRow?.envelopeEffect;
		return !!(effect && effect.effect === EffectAlgorithms.SONG_END);
	}

	_envelopeValueNum(patternRow) {
		if (patternRow?.envelopeValue == null || patternRow.envelopeValue < 0) return null;
		return Number(patternRow.envelopeValue);
	}

	_applySharedPatternEnvelope(state, patternRow, registerState) {
		const envelopeValueNum = this._envelopeValueNum(patternRow);
		const hasPortamento =
			patternRow?.envelopeEffect?.effect === EffectAlgorithms.PORTAMENTO &&
			envelopeValueNum !== null &&
			envelopeValueNum > 0;
		if (envelopeValueNum !== null && envelopeValueNum > 0 && !hasPortamento) {
			state.envelopeBaseValue = envelopeValueNum;
			this._resetAllEnvelopeEffects(state);
			registerState.envelopePeriod = Math.round(envelopeValueNum) & 0xffff;
			return true;
		}
		return false;
	}

	_processEnvelope(state, channelIndex, row, patternRow, registerState, mode) {
		if (!state.channelEnvelopeEnabled) return;
		if (state.channelMuted[channelIndex]) return;
		if (state.channelInstruments[channelIndex] < 0) {
			state.channelEnvelopeEnabled[channelIndex] = false;
			this.channelMixerState[channelIndex].envelope = false;
			registerState.channels[channelIndex].mixer.envelope = false;
			return;
		}

		if (row?.holdPlayback) {
			if (!state.pt3Mode) this._applySharedPatternEnvelope(state, patternRow, registerState);
			this._processEnvelopeEffects(state, channelIndex, row, patternRow);
			return;
		}

		const shapeSet = isPatternEnvelopeShapeSet(row.envelopeShape);
		const applyValue = mode?.value !== false && (!state.pt3Mode || shapeSet);
		const applyEffects = mode?.effects !== false;
		const rawShape = typeof row.envelopeShape === 'number' ? row.envelopeShape : 0;
		if (state.channelPatternEnvelopeShapes) {
			state.channelPatternEnvelopeShapes[channelIndex] = rawShape;
		}
		if (rawShape !== 0 && state.channelEnvelopeColumnShape) {
			state.channelEnvelopeColumnShape[channelIndex] = rawShape;
		}
		const syncbuzzerOwnsEnvelopeShape = this.isSyncbuzzerEnvelopeShapeSource(
			state,
			channelIndex
		);
		const envelopeValueNum = this._envelopeValueNum(patternRow);
		const appliedValue = applyValue
			? this._applySharedPatternEnvelope(state, patternRow, registerState)
			: false;

		if (
			applyValue &&
			!appliedValue &&
			shapeSet &&
			(envelopeValueNum === 0 || envelopeValueNum === null)
		) {
			state.envelopeBaseValue = 0;
			state.envelopeSlideCurrent = 0;
			state.envelopeSlideDelta = 0;
			state.envelopeSlideDelay = 0;
			state.envelopeSlideDelayCounter = 0;
			if (envelopeValueNum === 0) {
				this._resetAllEnvelopeEffects(state);
			}
			registerState.envelopePeriod = 0;
		}

		if (shapeSet) {
			if (envelopeValueNum === null || envelopeValueNum >= 0) {
				if (!syncbuzzerOwnsEnvelopeShape) {
					registerState.envelopeShape = row.envelopeShape;
					registerState.forceEnvelopeShapeWrite = true;
				}
				state.channelEnvelopeEnabled[channelIndex] = true;

				const envelopeDisabledByOnOff = this.envelopeOffPhase(state);

				if (!envelopeDisabledByOnOff) {
					this.channelMixerState[channelIndex].envelope = true;
					registerState.channels[channelIndex].mixer.envelope = true;
				} else {
					this.channelMixerState[channelIndex].envelope = false;
					registerState.channels[channelIndex].mixer.envelope = false;
				}
			}
		} else if (row.envelopeShape === 15) {
			if (this.syncbuzzerOutranksPatternEnvelopeOff(state, channelIndex)) {
				state.channelEnvelopeEnabled[channelIndex] = true;
				const envelopeDisabledByOnOff = this.envelopeOffPhase(state);
				if (!envelopeDisabledByOnOff) {
					this.channelMixerState[channelIndex].envelope = true;
					registerState.channels[channelIndex].mixer.envelope = true;
				} else {
					this.channelMixerState[channelIndex].envelope = false;
					registerState.channels[channelIndex].mixer.envelope = false;
				}
			} else {
				state.channelEnvelopeEnabled[channelIndex] = false;
				this.channelMixerState[channelIndex].envelope = false;
				registerState.channels[channelIndex].mixer.envelope = false;
			}
		}

		if (applyEffects) {
			this._processEnvelopeEffects(state, channelIndex, row, patternRow);
		}
	}

	_resetAllEnvelopeEffects(state) {
		state.envelopeSlideCurrent = 0;
		state.envelopeSlideDelta = 0;
		state.envelopeSlideDelay = 0;
		state.envelopeSlideDelayCounter = 0;
		state.envelopePortamentoActive = false;
		state.envelopeVibratoCounter = 0;
		state.envelopeVibratoSliding = 0;
		state.envelopeArpeggioCounter = 0;
		state.envelopeOnOffCounter = 0;
		state.envelopeOnOffActive = false;
		state.envelopeEffectTable = -1;
		state.autoEnvelopeActive = false;
		clearAyAutoEnvelopeTable(state);
	}

	_processEnvelopeEffects(state, channelIndex, row, patternRow) {
		if (!patternRow || !patternRow.envelopeEffect) return;

		const effect = patternRow.envelopeEffect;
		const hasTableIndex =
			'tableIndex' in effect &&
			effect.tableIndex !== undefined &&
			effect.tableIndex !== null &&
			effect.tableIndex >= 0;
		const autoEnvelope = isAyAutoEnvelopeEffect(effect);

		if (autoEnvelope && hasTableIndex) {
			state.envelopeEffectTable = -1;
			startAyAutoEnvelopeTable(state, effect);
		} else if (hasTableIndex) {
			this._initEnvelopeEffectTable(state, effect);
		} else {
			state.envelopeEffectTable = -1;
			if (autoEnvelope) clearAyAutoEnvelopeTable(state);
		}

		const resets = EffectAlgorithms.getEffectActivationResets(effect.effect);
		if (resets.portamento) {
			state.envelopePortamentoActive = false;
		}
		if (resets.slide) {
			state.envelopeSlideDelta = 0;
			state.envelopeSlideDelayCounter = 0;
		}

		switch (effect.effect) {
			case EffectAlgorithms.ARPEGGIO:
				this._initEnvelopeArpeggio(state, effect, hasTableIndex);
				break;
			case EffectAlgorithms.VIBRATO:
			case EffectAlgorithms.SINE_VIBRATO:
				this._initEnvelopeVibrato(state, effect, hasTableIndex);
				break;
			case EffectAlgorithms.SLIDE_UP:
				this._initEnvelopeSlide(state, effect, hasTableIndex, 1);
				break;
			case EffectAlgorithms.SLIDE_DOWN:
				this._initEnvelopeSlide(state, effect, hasTableIndex, -1);
				break;
			case EffectAlgorithms.PORTAMENTO:
				this._initEnvelopePortamento(state, effect, patternRow, hasTableIndex);
				break;
			case EffectAlgorithms.ON_OFF:
				this._initEnvelopeOnOff(state, effect, hasTableIndex);
				break;
			case EffectAlgorithms.DETUNE:
				this._initEnvelopeDetune(state, effect, hasTableIndex);
				break;
			case EffectAlgorithms.AUTO_ENVELOPE:
				if (autoEnvelope && !hasTableIndex) {
					this._initAutoEnvelope(state, effect);
				}
				break;
		}
	}

	_initEnvelopeArpeggio(state, effect, hasTableIndex) {
		if (!hasTableIndex && (effect.parameter ?? 0) === 0) {
			state.envelopeArpeggioCounter = 0;
			state.envelopeArpeggioSemitone1 = 0;
			state.envelopeArpeggioSemitone2 = 0;
			state.envelopeArpeggioPosition = 0;
			state.envelopeArpeggioBaseValue = 0;
			return;
		}

		if (hasTableIndex) {
			const arpeggioState = EffectAlgorithms.initArpeggio(0, effect.delay);
			state.envelopeArpeggioSemitone1 = 0;
			state.envelopeArpeggioSemitone2 = 0;
			state.envelopeArpeggioDelay = arpeggioState.delay;
			state.envelopeArpeggioCounter = arpeggioState.counter;
			state.envelopeArpeggioPosition = arpeggioState.position;
		} else {
			const arpeggioState = EffectAlgorithms.initArpeggio(effect.parameter, effect.delay);
			state.envelopeArpeggioSemitone1 = arpeggioState.semitone1;
			state.envelopeArpeggioSemitone2 = arpeggioState.semitone2;
			state.envelopeArpeggioDelay = arpeggioState.delay;
			state.envelopeArpeggioCounter = arpeggioState.counter;
			state.envelopeArpeggioPosition = arpeggioState.position;
		}
	}

	_initEnvelopeVibrato(state, effect, hasTableIndex) {
		const param = hasTableIndex ? this._getEnvelopeEffectTableValue(state) : effect.parameter;
		const vibratoState = EffectAlgorithms.startVibrato(
			{
				effectType: state.envelopeVibratoType,
				speed: state.envelopeVibratoSpeed,
				depth: state.envelopeVibratoDepth,
				counter: state.envelopeVibratoCounter,
				position: state.envelopeVibratoPosition
			},
			param,
			effect.delay,
			effect.effect
		);
		state.envelopeVibratoType = vibratoState.effectType;
		state.envelopeVibratoSpeed = vibratoState.speed;
		state.envelopeVibratoDepth = vibratoState.depth;
		state.envelopeVibratoDelay = vibratoState.delay;
		state.envelopeVibratoCounter = vibratoState.counter;
		state.envelopeVibratoPosition = vibratoState.position;
		if (EffectAlgorithms.stopsSineVibrato(effect.effect, vibratoState.depth)) {
			state.envelopeVibratoSliding = 0;
		}
	}

	_initEnvelopeSlide(state, effect, hasTableIndex, direction) {
		const param = hasTableIndex ? this._getEnvelopeEffectTableValue(state) : effect.parameter;
		const slideState = EffectAlgorithms.initSlide(
			direction * param,
			state.resolveSlideDelay(effect.delay)
		);
		state.envelopeSlideDelay = slideState.delay;
		state.envelopeSlideDelayCounter = state.pt3Mode ? slideState.delay : slideState.counter;
		state.envelopeSlideDelta = slideState.step;
	}

	_initEnvelopePortamento(state, effect, patternRow, hasTableIndex) {
		if (patternRow.envelopeValue < 0) return;

		const targetValue = patternRow.envelopeValue;
		const currentValue = state.envelopeBaseValue;
		if (currentValue < 0) return;

		const param = hasTableIndex ? this._getEnvelopeEffectTableValue(state) : effect.parameter;
		const portamentoState = EffectAlgorithms.initPortamento(
			currentValue,
			targetValue,
			param,
			effect.delay
		);
		state.envelopePortamentoTarget = portamentoState.target;
		state.envelopePortamentoDelta = portamentoState.delta;
		state.envelopePortamentoActive = portamentoState.active;
		state.envelopePortamentoStep = portamentoState.step;
		state.envelopePortamentoDelay = portamentoState.delay;
		state.envelopePortamentoCount = portamentoState.counter;
	}

	_initEnvelopeOnOff(state, effect, hasTableIndex) {
		const param = hasTableIndex ? this._getEnvelopeEffectTableValue(state) : effect.parameter;
		const onOffState = EffectAlgorithms.initOnOff(param);
		state.envelopeOffDuration = onOffState.offDuration;
		state.envelopeOnDuration = onOffState.onDuration;
		state.envelopeOnOffCounter = onOffState.counter;
		state.envelopeOnOffEnabled = onOffState.enabled;
		state.envelopeOnOffActive = true;
	}

	_initEnvelopeDetune(state, effect, hasTableIndex) {
		const param = hasTableIndex ? this._getEnvelopeEffectTableValue(state) : effect.parameter;
		state.envelopeDetune = (param & 0xff) - 0x80;
	}

	_initAutoEnvelope(state, effect) {
		const numerator = (effect.parameter >> 4) & 0xf;
		const denominator = effect.parameter & 0xf;
		if (numerator > 0 && denominator > 0) {
			state.autoEnvelopeActive = true;
			state.autoEnvelopeNumerator = numerator;
			state.autoEnvelopeDenominator = denominator;
		}
	}

	_initEnvelopeEffectTable(state, effect) {
		state.envelopeEffectTable = effect.tableIndex;
		state.envelopeEffectTablePosition = 0;
		state.envelopeEffectTableCounter = effect.delay || 1;
		state.envelopeEffectTableDelay = effect.delay || 1;
		state.envelopeEffectType = effect.effect;
	}

	_getEnvelopeEffectTableValue(state) {
		const tableIndex = state.envelopeEffectTable;
		if (tableIndex < 0) return 0;

		const table = state.getTable(tableIndex);
		if (!table || !table.rows || table.rows.length === 0) return 0;

		const position = state.envelopeEffectTablePosition;
		return table.rows[position] || 0;
	}

	processEnvelopeEffectTable(state) {
		const tableIndex = state.envelopeEffectTable;
		if (tableIndex < 0) return;
		if (state.envelopeEffectType === EffectAlgorithms.ARPEGGIO) return;

		const table = state.getTable(tableIndex);
		if (!table || !table.rows || table.rows.length === 0) return;

		state.envelopeEffectTableCounter--;
		if (state.envelopeEffectTableCounter <= 0) {
			state.envelopeEffectTableCounter = state.envelopeEffectTableDelay;
			state.envelopeEffectTablePosition++;

			if (state.envelopeEffectTablePosition >= table.rows.length) {
				if (table.loop >= 0 && table.loop < table.rows.length) {
					state.envelopeEffectTablePosition = table.loop;
				} else {
					state.envelopeEffectTablePosition = 0;
				}
			}

			this._applyEnvelopeEffectTableParameter(state);
		}
	}

	_applyEnvelopeEffectTableParameter(state) {
		const effectType = state.envelopeEffectType;
		const param = this._getEnvelopeEffectTableValue(state);

		switch (effectType) {
			case EffectAlgorithms.VIBRATO:
			case EffectAlgorithms.SINE_VIBRATO: {
				const { speed, depth } = EffectAlgorithms.parseVibratoParameter(param, effectType);
				state.envelopeVibratoSpeed = speed;
				state.envelopeVibratoDepth = depth;
				break;
			}
			case EffectAlgorithms.SLIDE_UP:
				state.envelopeSlideDelta = param;
				break;
			case EffectAlgorithms.SLIDE_DOWN:
				state.envelopeSlideDelta = -param;
				break;
			case EffectAlgorithms.PORTAMENTO: {
				const delta = state.envelopePortamentoDelta;
				const currentSliding = state.envelopeSlideCurrent;
				state.envelopePortamentoStep =
					param * EffectAlgorithms.getPortamentoStepSign(delta, currentSliding);
				break;
			}
			case EffectAlgorithms.ON_OFF: {
				const { offDuration, onDuration } = EffectAlgorithms.parseOnOffParameter(param);
				state.envelopeOffDuration = offDuration;
				state.envelopeOnDuration = onDuration;
				break;
			}
		}
	}

	processSampleInstrument(state, registerState, channelIndex, instrument, isSoundEnabled) {
		state.channelInstrumentVolumes[channelIndex] = 15;
		state.channelAmplitudeSliding[channelIndex] = 0;

		const patternVolume = state.channelPatternVolumes[channelIndex];
		const envelopeDisabledByOnOff = this.envelopeOffPhase(state);
		const finalVolume = this.calculateVolume(
			patternVolume,
			15,
			0,
			false,
			false,
			false,
			envelopeDisabledByOnOff
		);

		if (!isSoundEnabled) {
			registerState.channels[channelIndex].volume = 0;
			registerState.channels[channelIndex].mixer.tone = false;
			registerState.channels[channelIndex].mixer.noise = false;
			registerState.channels[channelIndex].mixer.envelope = false;
			disableAllChannelTimerEffects(
				ensureChannelTimerEffects(registerState.channels[channelIndex])
			);
			this.channelMixerState[channelIndex].tone = false;
			this.channelMixerState[channelIndex].noise = false;
			this.channelMixerState[channelIndex].envelope = false;
			return;
		}

		registerState.channels[channelIndex].mixer.tone = false;
		registerState.channels[channelIndex].mixer.noise = false;
		registerState.channels[channelIndex].mixer.envelope = false;
		this.channelMixerState[channelIndex].tone = false;
		this.channelMixerState[channelIndex].noise = false;
		this.channelMixerState[channelIndex].envelope = false;
		state.channelEnvelopeEnabled[channelIndex] = false;
		registerState.channels[channelIndex].volume = finalVolume;

		const sidPeriod = computeSampleSidPeriod(
			state.aymFrequency,
			resolveSamplePlaybackRate(instrument, 44100)
		);
		const sidBaseVolume = getAySidBaseVolume(finalVolume);
		disableAllChannelTimerEffects(
			ensureChannelTimerEffects(registerState.channels[channelIndex])
		);
		ensureChannelTimerEffects(registerState.channels[channelIndex]).sid =
			createVolumeTimerEffect({
				enabled: true,
				pwm: false,
				period: sidPeriod,
				periodLow: sidPeriod,
				baseVolume: sidBaseVolume,
				waveform: [15, 0],
				waveformLoop: 0,
				resetPhase: state.channelTimerEffectReset?.[channelIndex] ?? false
			});
		if (state.channelTimerEffectReset) {
			state.channelTimerEffectReset[channelIndex] = false;
		}
	}

	updateSamplePlayback(
		state,
		registerState,
		ayumiEngine,
		outputSampleRate,
		resolveAyumiChannelIndex = (channelIndex) => channelIndex
	) {
		if (!ayumiEngine || !outputSampleRate) {
			return;
		}

		for (let channelIndex = 0; channelIndex < state.channelInstruments.length; channelIndex++) {
			if (state.channelMuted[channelIndex]) {
				continue;
			}
			if (!state.channelSoundEnabled[channelIndex]) {
				continue;
			}

			const instrumentIndex = state.channelInstruments[channelIndex];
			const instrument = instrumentIndex >= 0 ? state.instruments[instrumentIndex] : null;
			if (!instrumentHasSample(instrument)) {
				continue;
			}

			const sidEffect = ensureChannelTimerEffects(registerState.channels[channelIndex]).sid;
			if (!sidEffect?.enabled || sidEffect.kind !== TIMER_EFFECT_KIND_VOLUME) {
				continue;
			}

			const effectiveTone = this.getEffectiveTone(state, channelIndex);
			if (effectiveTone <= 0) {
				continue;
			}

			const playback = advanceSamplePosition(
				state,
				channelIndex,
				instrument,
				outputSampleRate,
				effectiveTone
			);
			if (!playback.active) {
				disableAllChannelTimerEffects(
					ensureChannelTimerEffects(registerState.channels[channelIndex])
				);
				state.channelSoundEnabled[channelIndex] = false;
				continue;
			}

			const ayumiChannelIndex = resolveAyumiChannelIndex(channelIndex);
			if (ayumiChannelIndex < 0 || ayumiChannelIndex >= 3) {
				continue;
			}
			ayumiEngine.applySampleSidVolume(ayumiChannelIndex, playback.volume);
		}
	}

	instrumentEnvelopeShape(state, channelIndex) {
		if (state.channelMuted?.[channelIndex]) return null;
		const { instrument } = getChannelInstrument(state, channelIndex);
		if (!instrument || instrumentHasSample(instrument)) return null;
		const row = sampleAyMixerRow(
			instrument,
			state.instrumentPositions[channelIndex],
			channelInstrumentReleaseTick(state, channelIndex)
		);
		if (!row) return null;
		return row.envelopeShape | 0;
	}

	applyInstrumentEnvelopeShape(state, registerState, channelIndex, shape) {
		if (shape <= 0) {
			if (this.syncbuzzerHasExplicitShape(state, channelIndex)) {
				state.channelEnvelopeEnabled[channelIndex] = true;
			}
			if (!state.channelEnvelopeShapeOverride?.[channelIndex]) return;
			state.channelEnvelopeShapeOverride[channelIndex] = false;
			this.writeEnvelopeShape(
				state,
				registerState,
				channelIndex,
				state.channelEnvelopeColumnShape?.[channelIndex] | 0
			);
			return;
		}
		if (state.channelEnvelopeShapeOverride) {
			state.channelEnvelopeShapeOverride[channelIndex] = true;
		}
		this.writeEnvelopeShape(state, registerState, channelIndex, shape | 0);
	}

	writeEnvelopeShape(state, registerState, channelIndex, shape) {
		if (shape <= 0) return;
		if (shape >= 15) {
			if (this.syncbuzzerHasExplicitShape(state, channelIndex)) {
				state.channelEnvelopeEnabled[channelIndex] = true;
				return;
			}
			state.channelEnvelopeEnabled[channelIndex] = false;
			this.channelMixerState[channelIndex].envelope = false;
			registerState.channels[channelIndex].mixer.envelope = false;
			return;
		}
		if (this.isSyncbuzzerEnvelopeShapeSource(state, channelIndex)) {
			state.channelEnvelopeEnabled[channelIndex] = true;
			return;
		}
		registerState.envelopeShape = shape & 0xf;
		state.channelEnvelopeEnabled[channelIndex] = true;
	}

	applyInstrumentEnvelopeShapes(state, registerState) {
		const count = state.channelInstruments?.length ?? 0;
		for (let channelIndex = 0; channelIndex < count; channelIndex++) {
			if (!state.channelSoundEnabled[channelIndex]) continue;
			const shape = this.instrumentEnvelopeShape(state, channelIndex);
			if (shape == null) continue;
			this.applyInstrumentEnvelopeShape(state, registerState, channelIndex, shape);
		}
	}

	_silenceChannel(registerState, channelIndex) {
		registerState.channels[channelIndex].volume = 0;
		registerState.channels[channelIndex].mixer.tone = false;
		registerState.channels[channelIndex].mixer.noise = false;
		registerState.channels[channelIndex].mixer.envelope = false;
		disableAllChannelTimerEffects(
			ensureChannelTimerEffects(registerState.channels[channelIndex])
		);
		this.channelMixerState[channelIndex].tone = false;
		this.channelMixerState[channelIndex].noise = false;
		this.channelMixerState[channelIndex].envelope = false;
	}

	processInstruments(state, registerState) {
		state.envelopeAddValue = 0;
		this.applyInstrumentEnvelopeShapes(state, registerState);
		if (state.autoEnvelopeActive) {
			this.processAutoEnvelope(state, registerState);
		}
		this.processEnvelopeArpeggio(state);

		for (let channelIndex = 0; channelIndex < state.channelInstruments.length; channelIndex++) {
			const isMuted = state.channelMuted[channelIndex];
			const isSoundEnabled = state.channelSoundEnabled[channelIndex];
			const onOffHalted = isChannelOnOffHalted(state, channelIndex);

			if (isMuted) {
				registerState.channels[channelIndex].volume = 0;
				registerState.channels[channelIndex].mixer.tone = false;
				registerState.channels[channelIndex].mixer.noise = false;
				registerState.channels[channelIndex].mixer.envelope = false;
				this.channelMixerState[channelIndex].tone = false;
				this.channelMixerState[channelIndex].noise = false;
				this.channelMixerState[channelIndex].envelope = false;
				continue;
			}

			const { instrumentIndex, instrument } = getChannelInstrument(state, channelIndex);

			if (instrumentHasSample(instrument)) {
				this.processSampleInstrument(
					state,
					registerState,
					channelIndex,
					instrument,
					isSoundEnabled
				);
				continue;
			}

			if (!channelHasAssignedInstrument(state, channelIndex)) {
				registerState.channels[channelIndex].volume = 0;
				registerState.channels[channelIndex].mixer.tone = false;
				registerState.channels[channelIndex].mixer.noise = false;
				registerState.channels[channelIndex].mixer.envelope = false;
				this.channelMixerState[channelIndex].tone = false;
				this.channelMixerState[channelIndex].noise = false;
				this.channelMixerState[channelIndex].envelope = false;
				state.channelEnvelopeEnabled[channelIndex] = false;
				continue;
			}

			if (!isSoundEnabled) {
				this._silenceChannel(registerState, channelIndex);
				continue;
			}

			if (state.instrumentPositions[channelIndex] === PT3_PAST_SAMPLE_END) {
				this._silenceChannel(registerState, channelIndex);
				state.instrumentPositions[channelIndex] = pt3SampleLength(instrument);
				continue;
			}

			const timerPlayback = this.resolveTimerRowPlayback(instrument);
			const instrumentRow = sampleAyMixerRow(
				instrument,
				state.instrumentPositions[channelIndex],
				channelInstrumentReleaseTick(state, channelIndex)
			);
			if (!instrumentRow) {
				registerState.channels[channelIndex].mixer.tone = false;
				registerState.channels[channelIndex].mixer.noise = false;
				registerState.channels[channelIndex].mixer.envelope = false;
				this.channelMixerState[channelIndex].tone = false;
				this.channelMixerState[channelIndex].noise = false;
				this.channelMixerState[channelIndex].envelope = false;
				this.advanceChannelInstrumentRows(
					state,
					channelIndex,
					timerPlayback.timerRowsLength,
					timerPlayback.timerLoop,
					onOffHalted
				);
				continue;
			}

			const effectiveTone = this.getEffectiveTone(state, channelIndex);
			if (effectiveTone === 0) {
				this.advanceChannelInstrumentRows(
					state,
					channelIndex,
					timerPlayback.timerRowsLength,
					timerPlayback.timerLoop,
					onOffHalted
				);
				continue;
			}

			let sampleTone = state.channelToneAccumulator[channelIndex];
			if (instrumentRow.toneAdd !== 0) {
				sampleTone = sampleTone + instrumentRow.toneAdd;
			}

			if (instrumentRow.toneAccumulation) {
				state.channelToneAccumulator[channelIndex] = sampleTone;
			}

			const finalTone = fitAyTone(
				state.channelCurrentNotes[channelIndex],
				effectiveTone + sampleTone
			);
			registerState.channels[channelIndex].tone = finalTone;

			if (instrumentRow.noise) {
				const noiseValue =
					state.channelNoiseAccumulator[channelIndex] + instrumentRow.noiseAdd;
				if (instrumentRow.noiseAccumulation) {
					state.channelNoiseAccumulator[channelIndex] = noiseValue & 31;
				}
				state.noiseAddValue = noiseValue & 31;
			}

			//not sure about this "if" condition logic from vt2, for now lets leave it there
			if (!instrumentRow.noise) {
				const envelopeAddValue = instrumentRow.envelopeAdd || 0;
				const envelopeValue =
					state.channelEnvelopeAccumulator[channelIndex] + envelopeAddValue;
				if (instrumentRow.envelopeAccumulation) {
					state.channelEnvelopeAccumulator[channelIndex] = envelopeValue & 0xffff;
				}
				state.envelopeAddValue += envelopeValue;
			}

			if (instrumentRow.volume >= 0) {
				state.channelInstrumentVolumes[channelIndex] = instrumentRow.volume;
			}

			if (instrumentRow.amplitudeSliding) {
				if (instrumentRow.amplitudeSlideUp) {
					if (state.channelAmplitudeSliding[channelIndex] < 15) {
						state.channelAmplitudeSliding[channelIndex]++;
					}
				} else {
					if (state.channelAmplitudeSliding[channelIndex] > -15) {
						state.channelAmplitudeSliding[channelIndex]--;
					}
				}
			}

			const patternVolume = state.channelPatternVolumes[channelIndex];
			const instrumentVolume = state.channelInstrumentVolumes[channelIndex];
			const amplitudeSliding = state.channelAmplitudeSliding[channelIndex];

			const envelopeDisabledByOnOff = this.envelopeOffPhase(state);

			let finalVolume = this.calculateVolume(
				patternVolume,
				instrumentVolume,
				amplitudeSliding,
				instrumentRow.envelope,
				state.channelEnvelopeEnabled[channelIndex],
				false,
				envelopeDisabledByOnOff
			);

			registerState.channels[channelIndex].mixer.tone = instrumentRow.tone;
			registerState.channels[channelIndex].mixer.noise = instrumentRow.noise;
			this.channelMixerState[channelIndex].tone = instrumentRow.tone;
			this.channelMixerState[channelIndex].noise = instrumentRow.noise;

			const ayFields = normalizeAyInstrumentFields(instrument);
			const timerRow = sampleAyTimerRow(
				instrument,
				state.instrumentPositions[channelIndex],
				channelInstrumentReleaseTick(state, channelIndex)
			) ?? {
				sid: false,
				syncbuzzer: false,
				fm: false,
				envFm: false
			};
			const sidActive = timerRow.sid && !instrumentRow.envelope;
			const syncbuzzerActive =
				timerRow.syncbuzzer &&
				instrumentRow.envelope &&
				state.channelEnvelopeEnabled[channelIndex] &&
				!envelopeDisabledByOnOff;
			const fmActive = timerRow.fm && instrumentRow.tone;
			const envFmActive =
				timerRow.envFm &&
				instrumentRow.envelope &&
				state.channelEnvelopeEnabled[channelIndex] &&
				!envelopeDisabledByOnOff;
			const timerEffectPeriod = computeTimerEffectPeriod(finalTone, timerRow);
			registerState.channels[channelIndex].timerPeriodDetune = {
				semitone: effectiveRowToneDetune(timerRow),
				detune: effectiveRowDetune(timerRow)
			};
			const sidPwmSupported = sidActive && rowSupportsSidTimerPwm(timerRow);
			const syncbuzzerPwmSupported =
				syncbuzzerActive && rowSupportsSyncbuzzerTimerPwm(timerRow);
			const fmPwmSupported = fmActive && rowSupportsFmTimerPwm(timerRow);
			const envFmPwmSupported = envFmActive && rowSupportsEnvFmTimerPwm(timerRow);
			const pwmSupported =
				sidPwmSupported || syncbuzzerPwmSupported || fmPwmSupported || envFmPwmSupported;
			const pwmSweepSpeed = pwmSupported
				? resolveChannelTimerPwmSweep(
						state,
						channelIndex,
						effectiveRowTimerPwmSweep(ayFields, timerRow)
					)
				: 0;
			const maxPwmDuty = pwmSupported
				? resolveChannelTimerPwmDuty(
						state,
						channelIndex,
						effectiveRowTimerPwmDuty(ayFields, timerRow)
					)
				: DEFAULT_AY_TIMER_PWM_DUTY;
			const minPwmDuty = pwmSupported
				? resolveChannelTimerPwmSweepMin(
						state,
						channelIndex,
						effectiveRowTimerPwmSweepMin(ayFields, timerRow),
						maxPwmDuty
					)
				: maxPwmDuty;
			let effectivePwmDuty = maxPwmDuty;
			if (pwmSweepSpeed !== 0) {
				const advanced = advanceTimerPwmSweep(
					state.channelTimerPwmSweep[channelIndex],
					pwmSweepSpeed,
					minPwmDuty,
					maxPwmDuty,
					resolveChannelTimerPwmSweepStartPhase(
						state,
						channelIndex,
						ayFields.timerPwmSweepStartPhase
					),
					resolveChannelTimerPwmSweepShape(
						state,
						channelIndex,
						ayFields.timerPwmSweepShape
					)
				);
				state.channelTimerPwmSweep[channelIndex] = advanced.phase;
				effectivePwmDuty = advanced.duty;
			}
			const timerPwmPeriods = computeTimerPwmPeriods(timerEffectPeriod, effectivePwmDuty);
			const syncbuzzerWaveform = resolveSyncbuzzerWaveform(
				timerRow,
				this.patternEnvelopeShapeForSyncbuzzer(state, channelIndex),
				instrumentRow.envelopeShape | 0
			);
			const syncbuzzerUsesPwm = syncbuzzerPwmSupported && syncbuzzerWaveform.length === 2;

			if (
				instrumentRow.envelope &&
				state.channelEnvelopeEnabled[channelIndex] &&
				!envelopeDisabledByOnOff
			) {
				registerState.channels[channelIndex].mixer.envelope = true;
				this.channelMixerState[channelIndex].envelope = true;
				if (instrumentRow.retriggerEnvelope && !syncbuzzerActive) {
					registerState.forceEnvelopeShapeWrite = true;
				}
			} else {
				registerState.channels[channelIndex].mixer.envelope = false;
				this.channelMixerState[channelIndex].envelope = false;
			}

			registerState.channels[channelIndex].volume = finalVolume;
			this._applySourceMask(state, registerState, channelIndex);

			const sidBaseVolume = getAySidBaseVolume(finalVolume);
			const timerEffectReset = state.channelTimerEffectReset?.[channelIndex] ?? false;
			const channelTimerEffects = ensureChannelTimerEffects(
				registerState.channels[channelIndex]
			);
			disableAllChannelTimerEffects(channelTimerEffects);
			if (syncbuzzerActive) {
				channelTimerEffects.syncbuzzer = createEnvelopeShapeTimerEffect({
					enabled: true,
					pwm: syncbuzzerUsesPwm,
					period: syncbuzzerUsesPwm ? timerPwmPeriods.highPeriod : timerEffectPeriod,
					periodLow: syncbuzzerUsesPwm ? timerPwmPeriods.lowPeriod : timerEffectPeriod,
					waveform: syncbuzzerWaveform,
					waveformLoop: effectiveRowTimerWaveformLoop(timerRow),
					resetPhase: timerEffectReset
				});
			}
			if (sidActive) {
				channelTimerEffects.sid = createVolumeTimerEffect({
					enabled: true,
					pwm: sidPwmSupported,
					pwmByDutyIndex: sidPwmSupported,
					period: sidPwmSupported ? timerPwmPeriods.highPeriod : timerEffectPeriod,
					periodLow: sidPwmSupported ? timerPwmPeriods.lowPeriod : timerEffectPeriod,
					baseVolume: sidBaseVolume,
					waveform: effectiveRowTimerWaveform(timerRow),
					waveformLoop: effectiveRowTimerWaveformLoop(timerRow),
					resetPhase: timerEffectReset
				});
			}
			if (fmActive) {
				channelTimerEffects.fm = createToneTimerEffect({
					enabled: true,
					pwm: fmPwmSupported,
					period: fmPwmSupported ? timerPwmPeriods.highPeriod : timerEffectPeriod,
					periodLow: fmPwmSupported ? timerPwmPeriods.lowPeriod : timerEffectPeriod,
					baseTonePeriod: finalTone,
					fmOffsetMode: resolveAyFmOffsetMode(timerRow),
					waveform: effectiveRowFmWaveform(timerRow),
					waveformLoop: effectiveRowFmWaveformLoop(timerRow),
					resetPhase: timerEffectReset
				});
			}
			if (envFmActive) {
				channelTimerEffects.envFm = createEnvelopePeriodTimerEffect({
					enabled: true,
					pwm: envFmPwmSupported,
					period: envFmPwmSupported ? timerPwmPeriods.highPeriod : timerEffectPeriod,
					periodLow: envFmPwmSupported ? timerPwmPeriods.lowPeriod : timerEffectPeriod,
					baseEnvelopePeriod: Math.max(1, registerState.envelopePeriod & 0xffff),
					fmOffsetMode: resolveAyEnvFmOffsetMode(timerRow),
					waveform: effectiveRowEnvFmWaveform(timerRow),
					waveformLoop: effectiveRowEnvFmWaveformLoop(timerRow),
					resetPhase: timerEffectReset
				});
			}
			if (state.channelTimerEffectReset) {
				state.channelTimerEffectReset[channelIndex] = false;
			}

			this.advanceChannelInstrumentRows(
				state,
				channelIndex,
				timerPlayback.timerRowsLength,
				timerPlayback.timerLoop,
				onOffHalted
			);
		}

		processChannelOnOffCounters(state, state.channelInstruments.length);

		this.processEnvelopeOnOff(state);

		for (let channelIndex = 0; channelIndex < state.channelInstruments.length; channelIndex++) {
			if (state.channelMuted[channelIndex]) {
				registerState.channels[channelIndex].volume = 0;
				registerState.channels[channelIndex].mixer = {
					tone: false,
					noise: false,
					envelope: false
				};
			}
		}

		registerState.noise = (state.noiseBaseValue + state.noiseAddValue) & 0x1f;

		this.updateEnvelopeWithSlide(state, registerState);
		this.processEnvelopeVibrato(state);
		this.processEnvelopeSlide(state);
		this.processEnvelopePortamento(state);
		this.processEnvelopeEffectTable(state);
		advanceAyTimerPwmTables(state);
		advanceAyMixerTables(state, MIXER_FOLLOW_INSTRUMENT);
		advanceAyAutoEnvelopeTable(state);
	}

	getEffectiveTone(state, channelIndex) {
		return effectiveAyTone(state, channelIndex, state.channelCurrentNotes[channelIndex]);
	}

	getEffectiveBaseTone(state, channelIndex) {
		return effectiveAyTone(state, channelIndex, state.channelBaseNotes[channelIndex]);
	}

	processAutoEnvelope(state, registerState) {
		for (let ch = state.channelInstruments.length - 1; ch >= 0; ch--) {
			if (!state.channelEnvelopeEnabled[ch]) continue;
			if (state.channelMuted[ch]) continue;
			if (!state.channelSoundEnabled[ch]) continue;

			const envelopeShape = this.resolveChannelEnvelopeShapeForAutoEnvelope(
				state,
				ch,
				registerState
			);
			const divisor = this.getAutoEnvelopeDivisor(envelopeShape);
			if (divisor === null) continue;

			const effectiveBaseTone = this.getEffectiveBaseTone(state, ch);
			if (effectiveBaseTone <= 0) continue;

			const period = (effectiveBaseTone * state.autoEnvelopeNumerator) /
				(state.autoEnvelopeDenominator * divisor);
			state.envelopeBaseValue = state.envelopePitchDithering ? period : Math.round(period);
			return;
		}
	}

	resolveChannelEnvelopeShapeForAutoEnvelope(state, channelIndex, registerState) {
		const instrumentShape = this.instrumentEnvelopeShape(state, channelIndex);
		if (
			instrumentShape != null &&
			isPatternEnvelopeShapeSet(instrumentShape) &&
			!this.isSyncbuzzerEnvelopeShapeSource(state, channelIndex)
		) {
			return instrumentShape & 0xf;
		}
		const patternShape = state.channelPatternEnvelopeShapes?.[channelIndex];
		if (isPatternEnvelopeShapeSet(patternShape)) {
			return patternShape & 0xf;
		}
		return registerState.envelopeShape & 0xf;
	}

	getAutoEnvelopeDivisor(envelopeShape) {
		switch (envelopeShape) {
			case 8:
			case 12:
				return 16;
			case 10:
			case 14:
				return 32;
			default:
				return null;
		}
	}

	processEnvelopeVibrato(state) {
		if (state.envelopeVibratoCounter <= 0) {
			state.envelopeVibratoSliding = 0;
			return;
		}
		const result = EffectAlgorithms.processVibratoCounter(
			state.envelopeVibratoCounter,
			state.envelopeVibratoDelay,
			state.envelopeVibratoSpeed,
			state.envelopeVibratoPosition,
			state.envelopeVibratoType
		);
		state.envelopeVibratoCounter = result.counter;
		state.envelopeVibratoPosition = result.position;
		state.envelopeVibratoSliding = EffectAlgorithms.getVibratoOffset(
			state.envelopeVibratoPosition,
			state.envelopeVibratoSpeed,
			state.envelopeVibratoDepth,
			state.envelopeVibratoType
		);
	}

	processEnvelopeSlide(state) {
		if (state.envelopeSlideDelayCounter > 0) {
			state.envelopeSlideDelayCounter--;
			if (state.envelopeSlideDelayCounter === 0) {
				state.envelopeSlideDelayCounter = state.envelopeSlideDelay;
				state.envelopeSlideCurrent += state.envelopeSlideDelta;
			}
		}
	}

	processEnvelopePortamento(state) {
		if (state.envelopePortamentoActive && state.envelopePortamentoCount > 0) {
			const result = EffectAlgorithms.processPortamentoCounter(
				state.envelopePortamentoCount,
				state.envelopePortamentoDelay,
				state.envelopePortamentoStep,
				state.envelopeSlideCurrent,
				state.envelopePortamentoDelta,
				state.envelopePortamentoTarget,
				state.envelopeBaseValue
			);
			state.envelopePortamentoCount = result.counter;
			state.envelopeSlideCurrent = result.currentSliding;
			state.envelopeBaseValue = result.baseValue;
			state.envelopePortamentoActive = result.active;
		}
	}

	envelopeOffPhase(state) {
		return !!state.envelopeOnOffActive && !state.envelopeOnOffEnabled;
	}

	processEnvelopeOnOff(state) {
		if (state.envelopeOnOffCounter > 0) {
			const result = EffectAlgorithms.processOnOffCounter(
				state.envelopeOnOffCounter,
				state.envelopeOnDuration,
				state.envelopeOffDuration,
				state.envelopeOnOffEnabled
			);
			state.envelopeOnOffCounter = result.counter;
			state.envelopeOnOffEnabled = result.enabled;
		}
	}

	processEnvelopeArpeggio(state) {
		if (state.envelopeArpeggioCounter > 0) {
			const tableIndex = state.envelopeEffectTable;
			const isArpeggioTable =
				tableIndex >= 0 && state.envelopeEffectType === EffectAlgorithms.ARPEGGIO;

			let result;
			let semitoneOffset;

			if (isArpeggioTable) {
				const table = state.getTable(tableIndex);
				const rows = table?.rows ?? [];
				const tableLength = rows.length;
				const tableLoop =
					table?.loop != null && table.loop >= 0 && table.loop < tableLength
						? table.loop
						: -1;
				const pos = state.envelopeEffectTablePosition;

				result = EffectAlgorithms.processArpeggioCounterTable(
					state.envelopeArpeggioCounter,
					state.envelopeArpeggioDelay,
					pos,
					tableLength,
					tableLoop
				);
				state.envelopeEffectTablePosition = result.position;
				semitoneOffset = tableLength > 0 ? (rows[pos] ?? 0) : 0;
			} else {
				const currentPosition = state.envelopeArpeggioPosition;
				result = EffectAlgorithms.processArpeggioCounter(
					state.envelopeArpeggioCounter,
					state.envelopeArpeggioDelay,
					currentPosition
				);
				semitoneOffset = EffectAlgorithms.getArpeggioOffset(
					currentPosition,
					state.envelopeArpeggioSemitone1,
					state.envelopeArpeggioSemitone2
				);
			}

			state.envelopeArpeggioCounter = result.counter;
			state.envelopeArpeggioPosition = result.position;

			const baseEnvelopePeriod = state.envelopeBaseValue;
			if (baseEnvelopePeriod > 0) {
				const baseNoteIndex = this.envelopePeriodToNote(
					baseEnvelopePeriod,
					state.currentTuningTable
				);
				if (baseNoteIndex !== null) {
					const arpeggioNoteIndex = baseNoteIndex + semitoneOffset;
					const maxNote = state.currentTuningTable.length - 1;
					let finalNoteIndex = arpeggioNoteIndex;
					if (finalNoteIndex < 0) finalNoteIndex = 0;
					if (finalNoteIndex > maxNote) finalNoteIndex = maxNote;

					const period = state.currentTuningTable[finalNoteIndex] / 16;
					state.envelopeArpeggioBaseValue = state.envelopePitchDithering ? period : Math.round(period);
				} else {
					state.envelopeArpeggioBaseValue = baseEnvelopePeriod;
				}
			} else {
				state.envelopeArpeggioBaseValue = 0;
			}
		} else {
			state.envelopeArpeggioBaseValue = 0;
		}
	}

	envelopePeriodToNote(envelopePeriod, tuningTable) {
		if (envelopePeriod === 0) {
			return null;
		}

		let nearestNote = -1;
		let bestDistance = Infinity;

		for (let i = 0; i < tuningTable.length; i++) {
			const period = tuningTable[i] / 16;
			const noteEnvelopePeriod = Number.isInteger(envelopePeriod) ? Math.round(period) : period;
			if (noteEnvelopePeriod === envelopePeriod) {
				return i;
			}

			const distance = Math.abs(noteEnvelopePeriod - envelopePeriod);
			if (distance < bestDistance) {
				bestDistance = distance;
				nearestNote = i;
			}
		}

		return nearestNote >= 0 ? nearestNote : null;
	}

	updateEnvelopeWithSlide(state, registerState) {
		const baseValue =
			state.envelopeArpeggioCounter > 0
				? state.envelopeArpeggioBaseValue
				: state.envelopeBaseValue;

		if (baseValue > 0) {
			const vibratoOffset = state.envelopeVibratoSliding ?? 0;
			const detuneOffset = state.envelopeDetune ?? 0;
			const finalEnvelopeValue =
				baseValue +
				state.envelopeSlideCurrent +
				state.envelopeAddValue +
				vibratoOffset +
				detuneOffset;
			// Quantize once per interrupt, after all channels have contributed.
			// Carry the fractional period across rows without retriggering the shape.
			let period = Math.round(finalEnvelopeValue);
			if (state.envelopePitchDithering && !Number.isInteger(finalEnvelopeValue)) {
				const target = finalEnvelopeValue + state.envelopePitchError;
				period = Math.floor(target);
				state.envelopePitchError = target - period;
			}
			registerState.envelopePeriod = period & 0xffff;
		}
	}
}

export default AYAudioDriver;
