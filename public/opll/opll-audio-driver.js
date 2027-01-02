import { YmfmAudioDriver, ymfmAttenuation } from '../ymfm/ymfm-audio-driver.js';
import { applyYmfmVoiceMacros } from '../ymfm/ymfm-voice-fields.js';
import {
	OPLL_DRUM_MODE_FM_CHANNEL_COUNT,
	OPLL_FM_CHANNEL_COUNT,
	OPLL_LEVEL_MAX,
	OPLL_MODULATOR_LEVEL_MAX
} from './opll-constants.js';
import { OPLL_EFFECTS, opllDrumsSwitchedOff } from './opll-effects.js';
import {
	normalizeOpllInstrument,
	OPLL_DRUMS_PATCH,
	opllBytesFromVoice,
	opllDrumOfNote
} from './opll-patch.js';
import { OPLL_PITCH } from './opll-pitch.js';
import { opllDrumPitch } from './opll-register-writer.js';
import { OPLL_VOICE_FIELDS } from './opll-voice-fields.js';
import { OPLL_MACROS } from './opll-worklet-macros.js';

const MODULATOR_LEVEL_BYTE = 2;
const MODULATOR_LEVEL_MASK = 0x3f;

/** @typedef {import('./opll-patch.js').OpllInstrument & { bytes: number[] }} OpllSettings */

/**
 * @param {{ opll?: unknown }} instrument
 * @returns {OpllSettings}
 */
function readSettings(instrument) {
	const normalized = normalizeOpllInstrument(instrument.opll);
	return { ...normalized, bytes: opllBytesFromVoice(normalized.voice) };
}

/**
 * @param {number} patternVolume
 * @param {number} instrumentVolume
 */
export function opllAttenuation(patternVolume, instrumentVolume) {
	return ymfmAttenuation(patternVolume, instrumentVolume, OPLL_LEVEL_MAX);
}

/** @extends {YmfmAudioDriver<OpllSettings>} */
class OpllAudioDriver extends YmfmAudioDriver {
	constructor() {
		super({
			levelMax: OPLL_LEVEL_MAX,
			pitch: OPLL_PITCH,
			macros: OPLL_MACROS,
			effects: OPLL_EFFECTS,
			readSettings
		});
		this.drumMode = false;
		this.drumsOff = false;
	}

	/** @param {boolean} enabled */
	setDrumMode(enabled) {
		this.drumMode = enabled;
	}

	/** @returns {number} */
	_drumIndex(channelIndex) {
		if (!this.drumMode || this.drumsOff) return -1;
		return Math.max(-1, this._hardwareChannel(channelIndex) - OPLL_DRUM_MODE_FM_CHANNEL_COUNT);
	}

	_prepareNote(state, channelIndex, channel, settings, starts) {
		const picksDrum =
			settings.patch === OPLL_DRUMS_PATCH &&
			!this.drumMode &&
			this._hardwareChannel(channelIndex) >= OPLL_DRUM_MODE_FM_CHANNEL_COUNT;
		if (!picksDrum) channel.drum = -1;
		else if (starts || channel.drum < 0) {
			channel.drum = opllDrumOfNote(state.channelCurrentNotes[channelIndex]);
		}
	}

	_writeVoice(state, channelIndex, channel, settings, row) {
		const sustain = state.channelSustainOverride[channelIndex];
		channel.sustain = sustain >= 0 ? sustain === 1 : settings.sustain || row.sustain;
		const patch = state.channelPatchOverride[channelIndex];
		channel.patch = patch > 0 ? patch : row.patch > 0 ? row.patch : settings.patch;
		const bytes = settings.bytes;
		for (let index = 0; index < bytes.length; index++) channel.voice[index] = bytes[index];
		const level = state.channelLevelOverride[channelIndex];
		const base = level >= 0 ? level : settings.voice.level;
		const modulatorLevel = Math.max(
			0,
			Math.min(OPLL_MODULATOR_LEVEL_MAX, base - row.brightness)
		);
		channel.voice[MODULATOR_LEVEL_BYTE] =
			(channel.voice[MODULATOR_LEVEL_BYTE] & ~MODULATOR_LEVEL_MASK) | modulatorLevel;
		applyYmfmVoiceMacros(channel.voice, OPLL_VOICE_FIELDS, row);
		OPLL_EFFECTS.applyVoice(state, channelIndex, channel.voice);
	}

	_writePitch(state, channelIndex, channel, settings, row) {
		const drum = channel.drum >= 0 ? channel.drum : this._drumIndex(channelIndex);
		const offset = this._toneOffset(state, channelIndex, row);
		if (drum >= 0 && settings.drumPitch === 'fixed') {
			const pitch = opllDrumPitch(drum);
			channel.fnum = pitch.fnum;
			channel.block = pitch.block;
			return;
		}
		this._writeTunedPitch(state, channelIndex, channel, offset);
	}

	_switchDrums(state, registerState) {
		const drumsOff = this.drumMode && opllDrumsSwitchedOff(state);
		this.drumsOff = drumsOff;
		if (registerState.drumsOff === drumsOff) return;
		registerState.drumsOff = drumsOff;
		for (let channelIndex = 0; channelIndex < registerState.channelCount; channelIndex++) {
			if (this._hardwareChannel(channelIndex) < OPLL_DRUM_MODE_FM_CHANNEL_COUNT) continue;
			if (!registerState.channels[channelIndex].key) continue;
			if (drumsOff) state.channelKeyOn[channelIndex] = true;
			else if (!state.channelKeyOn[channelIndex]) {
				state.channelSoundEnabled[channelIndex] = false;
			}
		}
	}

	_ignoresNotes(channelIndex) {
		return this.drumsOff && this._hardwareChannel(channelIndex) >= OPLL_FM_CHANNEL_COUNT;
	}

	processInstruments(state, registerState) {
		this._switchDrums(state, registerState);
		super.processInstruments(state, registerState);
	}
}

export default OpllAudioDriver;
