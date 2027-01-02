import {
	assignPatternRowInstrument,
	channelInstrumentReleaseTick,
	getChannelInstrument,
	isChannelOnOffHalted,
	NOTE_RELEASE,
	processChannelOnOffCounters,
	releaseChannelInstrument
} from '../tracker/tracker-instrument-channel.js';
import EffectAlgorithms from '../tracker/effect-algorithms.js';
import { tuningValueAt } from '../tracker/tracker-notes.js';
import { fmTuningFrequency } from './fm-pitch.js';

/**
 * @template Settings
 * @typedef {{
 *   levelMax: number,
 *   pitch: import('./fm-pitch.js').FmPitch,
 *   macros: import('./ymfm-macro-sampler.js').YmfmMacroSampler,
 *   effects: import('./ymfm-effects.js').YmfmEffects,
 *   readSettings: (instrument: any) => Settings
 * }} YmfmDriverChip
 */

/**
 * @param {number} patternVolume
 * @param {number} instrumentVolume
 * @param {number} levelMax
 */
export function ymfmAttenuation(patternVolume, instrumentVolume, levelMax) {
	if (patternVolume <= 0 || instrumentVolume <= 0) return levelMax;
	const attenuation = 2 * levelMax - patternVolume - instrumentVolume;
	return Math.max(0, Math.min(levelMax, attenuation));
}

function isPitchedNote(note) {
	return Boolean(note) && note.name > 1 && note.name !== NOTE_RELEASE;
}

/** @template Settings */
export class YmfmAudioDriver {
	/** @param {YmfmDriverChip<Settings>} chip */
	constructor(chip) {
		this.chip = chip;
		this.resolveHardwareChannel = null;
		this.lastKeyId = 0;
		/** @type {WeakMap<object, Settings>} */
		this.instrumentSettings = new WeakMap();
	}

	/** @param {((channelIndex: number) => number) | null} resolver */
	setVirtualChannelMode(resolver) {
		this.resolveHardwareChannel = resolver;
	}

	/** @param {number} _channelCount */
	resizeChannels(_channelCount) {}

	_hardwareChannel(channelIndex) {
		return this.resolveHardwareChannel?.(channelIndex) ?? channelIndex;
	}

	/** @returns {Settings} */
	_settingsOf(instrument) {
		let settings = this.instrumentSettings.get(instrument);
		if (!settings) {
			settings = this.chip.readSettings(instrument);
			this.instrumentSettings.set(instrument, settings);
		}
		return settings;
	}

	processPatternRow(state, pattern, rowIndex, _patternRow, registerState) {
		for (let channelIndex = 0; channelIndex < pattern.channels.length; channelIndex++) {
			const row = pattern.channels[channelIndex]?.rows?.[rowIndex];
			if (!row || row.holdPlayback) continue;
			this.applyChannelRow(state, channelIndex, row, registerState);
		}
	}

	applyChannelRow(state, channelIndex, row, registerState) {
		if (!row) return;
		this.chip.effects.processRow(state, channelIndex, row);
		if (state.channelMuted[channelIndex]) return;
		if (row.note?.name === NOTE_RELEASE) {
			releaseChannelInstrument(state, channelIndex);
			return;
		}
		if (isPitchedNote(row.note)) {
			state.channelToneAccumulator[channelIndex] = 0;
			state.channelAmplitudeSliding[channelIndex] = 0;
			if (this._glides(row, registerState?.channels[channelIndex])) {
				state.channelKeyOn[channelIndex] = false;
			}
		}
		const assigned = assignPatternRowInstrument(state, channelIndex, row);
		if (assigned.changed) state.channelToneAccumulator[channelIndex] = 0;
	}

	_glides(row, channel) {
		return Boolean(
			channel?.key &&
				row.effects?.some((effect) => effect?.effect === EffectAlgorithms.PORTAMENTO)
		);
	}

	_prepareNote(_state, _channelIndex, _channel, _settings, _starts) {}

	_writeVoice(_state, _channelIndex, _channel, _settings, _row) {}

	_ignoresNotes(_channelIndex) {
		return false;
	}

	_instrumentLevel(state, channelIndex, row) {
		if (isChannelOnOffHalted(state, channelIndex)) return 0;
		return Math.min(
			this.chip.levelMax,
			row.volume + state.channelAmplitudeSliding[channelIndex]
		);
	}

	_writeReleasedLevel(_state, _channelIndex, _channel) {}

	_writeLevels(state, channelIndex, channel, settings, row) {
		channel.attenuation = ymfmAttenuation(
			state.channelPatternVolumes[channelIndex],
			this._instrumentLevel(state, channelIndex, row),
			this.chip.levelMax
		);
		this._writeVoice(state, channelIndex, channel, settings, row);
	}

	_slideAmplitude(state, channelIndex, row) {
		const { levelMax } = this.chip;
		const slide = state.channelAmplitudeSliding[channelIndex] + row.amplitudeSlide;
		state.channelAmplitudeSliding[channelIndex] = Math.max(
			-levelMax,
			Math.min(levelMax, slide)
		);
	}

	_toneOffset(state, channelIndex, row) {
		const offset = state.channelToneAccumulator[channelIndex] + row.toneAdd;
		if (row.toneAccumulation) state.channelToneAccumulator[channelIndex] = offset;
		return (
			offset +
			state.channelToneSliding[channelIndex] +
			state.channelVibratoSliding[channelIndex] +
			state.channelDetune[channelIndex]
		);
	}

	/**
	 * @param {Settings} _settings
	 * @returns {number | null}
	 */
	_lockedBlock(_settings) {
		return null;
	}

	_writePitch(state, channelIndex, channel, settings, row) {
		this._writeTunedPitch(
			state,
			channelIndex,
			channel,
			this._toneOffset(state, channelIndex, row),
			this._lockedBlock(settings)
		);
	}

	/**
	 * @param {any} state
	 * @param {number} channelIndex
	 * @param {any} channel
	 * @param {number} offset
	 * @param {number | null} [lockedBlock]
	 */
	_writeTunedPitch(state, channelIndex, channel, offset, lockedBlock = null) {
		const tuning = tuningValueAt(state, channelIndex, state.channelCurrentNotes[channelIndex]);
		if (tuning === null) return;
		this.chip.pitch.write(
			fmTuningFrequency(tuning + offset),
			state.clockRate,
			channel,
			lockedBlock
		);
	}

	refreshSoundingRow(state, registerState) {
		for (let channelIndex = 0; channelIndex < registerState.channelCount; channelIndex++) {
			const channel = registerState.channels[channelIndex];
			const { instrument } = getChannelInstrument(state, channelIndex);
			if (!channel.key || !instrument) continue;
			const position = Math.max(0, state.instrumentPositions[channelIndex] - 1);
			const releaseTick = channelInstrumentReleaseTick(state, channelIndex);
			const row = this.chip.macros.sample(instrument, position, releaseTick);
			const settings = this._settingsOf(instrument);
			this._prepareNote(state, channelIndex, channel, settings, false);
			this._writeLevels(state, channelIndex, channel, settings, row);
		}
	}

	_processChannel(state, channelIndex, channel) {
		const { instrument } = getChannelInstrument(state, channelIndex);
		const muted = state.channelMuted[channelIndex];
		if (this._ignoresNotes(channelIndex)) {
			state.channelSoundEnabled[channelIndex] = false;
			state.channelKeyOn[channelIndex] = false;
		}
		const halted = isChannelOnOffHalted(state, channelIndex);
		if (muted) channel.attenuation = this.chip.levelMax;
		if (muted || !instrument || !(state.channelSoundEnabled[channelIndex] || halted)) {
			channel.key = false;
			if (!muted) this._writeReleasedLevel(state, channelIndex, channel);
			return;
		}
		const position = state.instrumentPositions[channelIndex];
		const released = state.channelMacroReleased[channelIndex];
		const settings = this._settingsOf(instrument);
		const row = this.chip.macros.sample(
			instrument,
			position,
			channelInstrumentReleaseTick(state, channelIndex)
		);
		const starts = state.channelKeyOn[channelIndex] || !channel.key;
		const retriggers = row.retrigger && position > 0;
		const triggers = !released && (starts || retriggers);
		if (triggers) channel.keyId = ++this.lastKeyId;
		this._prepareNote(state, channelIndex, channel, settings, triggers);
		state.channelKeyOn[channelIndex] = false;
		channel.key = !released;
		if (!halted) this._slideAmplitude(state, channelIndex, row);
		this._writeLevels(state, channelIndex, channel, settings, row);
		this._writePitch(state, channelIndex, channel, settings, row);
		if (!halted) state.instrumentPositions[channelIndex] = position + 1;
	}

	processInstruments(state, registerState) {
		for (let channelIndex = 0; channelIndex < registerState.channelCount; channelIndex++) {
			this._processChannel(state, channelIndex, registerState.channels[channelIndex]);
			this.chip.effects.advanceChannelTables(state, channelIndex);
		}
		this.chip.effects.advanceSharedTables(state);
		processChannelOnOffCounters(state, registerState.channelCount);
	}
}
