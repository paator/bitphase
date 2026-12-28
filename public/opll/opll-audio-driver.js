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
import {
	OPLL_DRUM_MODE_FM_CHANNEL_COUNT,
	OPLL_LEVEL_MAX,
	OPLL_MODULATOR_LEVEL_MAX
} from './opll-constants.js';
import { advanceOpllEffectTables, processOpllEffects } from './opll-effects.js';
import { normalizeOpllInstrument, opllBytesFromVoice } from './opll-patch.js';
import { opllTuningFrequency, writeOpllPitch } from './opll-pitch.js';
import { opllDrumPitch } from './opll-register-writer.js';
import { sampleOpllMacroRow } from './opll-worklet-macros.js';

const MODULATOR_MULTIPLIER_BYTE = 0;
const MODULATOR_LEVEL_BYTE = 2;
const FEEDBACK_BYTE = 3;

/** @type {WeakMap<object, import('./opll-patch.js').OpllInstrument & { bytes: number[] }>} */
const instrumentSettings = new WeakMap();

/** @param {{ opll?: unknown }} instrument */
function settingsOf(instrument) {
	let settings = instrumentSettings.get(instrument);
	if (!settings) {
		const normalized = normalizeOpllInstrument(instrument.opll);
		settings = { ...normalized, bytes: opllBytesFromVoice(normalized.voice) };
		instrumentSettings.set(instrument, settings);
	}
	return settings;
}

/**
 * Writes a macro value into the low bits of a voice byte. Negative values keep the instrument's.
 *
 * @param {number[]} voice
 * @param {number} index
 * @param {number} mask
 * @param {number} value
 */
function overrideVoiceBits(voice, index, mask, value) {
	if (value >= 0) voice[index] = (voice[index] & ~mask) | value;
}

/**
 * Both volumes are in the chip's own 3 dB steps, so they add up as attenuation
 *
 * @param {number} patternVolume
 * @param {number} instrumentVolume
 */
export function opllAttenuation(patternVolume, instrumentVolume) {
	if (patternVolume <= 0 || instrumentVolume <= 0) return OPLL_LEVEL_MAX;
	const attenuation = 2 * OPLL_LEVEL_MAX - patternVolume - instrumentVolume;
	return Math.max(0, Math.min(OPLL_LEVEL_MAX, attenuation));
}

function isPitchedNote(note) {
	return Boolean(note) && note.name > 1 && note.name !== NOTE_RELEASE;
}

class OpllAudioDriver {
	constructor() {
		this.drumMode = false;
		this.resolveHardwareChannel = null;
		this.lastKeyId = 0;
	}

	/** @param {boolean} enabled */
	setDrumMode(enabled) {
		this.drumMode = enabled;
	}

	/** @param {((channelIndex: number) => number) | null} resolver */
	setVirtualChannelMode(resolver) {
		this.resolveHardwareChannel = resolver;
	}

	/** @param {number} _channelCount */
	resizeChannels(_channelCount) {}

	/** @returns {number} 0 for the bass drum up to 4 for the hi-hat, or -1 for an FM channel */
	_drumIndex(channelIndex) {
		if (!this.drumMode) return -1;
		const hardware = this.resolveHardwareChannel?.(channelIndex) ?? channelIndex;
		return Math.max(-1, hardware - OPLL_DRUM_MODE_FM_CHANNEL_COUNT);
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
		processOpllEffects(state, channelIndex, row);
		if (state.channelMuted[channelIndex]) return;
		if (row.note?.name === NOTE_RELEASE) {
			releaseChannelInstrument(state, channelIndex);
			return;
		}
		if (isPitchedNote(row.note)) {
			state.channelToneAccumulator[channelIndex] = 0;
			if (this._glides(row, registerState?.channels[channelIndex])) {
				state.channelKeyOn[channelIndex] = false;
			}
		}
		const assigned = assignPatternRowInstrument(state, channelIndex, row);
		if (assigned.changed) state.channelToneAccumulator[channelIndex] = 0;
	}

	/** Portamento bends the note that sounds instead of starting a new one */
	_glides(row, channel) {
		return Boolean(
			channel?.key &&
				row.effects?.some((effect) => effect?.effect === EffectAlgorithms.PORTAMENTO)
		);
	}

	_writeLevels(state, channelIndex, channel, settings, row) {
		const halted = isChannelOnOffHalted(state, channelIndex);
		channel.attenuation = halted
			? OPLL_LEVEL_MAX
			: opllAttenuation(state.channelPatternVolumes[channelIndex], row.volume);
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
		overrideVoiceBits(channel.voice, MODULATOR_LEVEL_BYTE, 0x3f, modulatorLevel);
		overrideVoiceBits(channel.voice, FEEDBACK_BYTE, 0x07, row.feedback);
		overrideVoiceBits(channel.voice, MODULATOR_MULTIPLIER_BYTE, 0x0f, row.modulatorMultiplier);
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

	_writePitch(state, channelIndex, channel, settings, row) {
		const drum = this._drumIndex(channelIndex);
		const offset = this._toneOffset(state, channelIndex, row);
		if (drum >= 0 && settings.drumPitch === 'fixed') {
			const pitch = opllDrumPitch(drum);
			channel.fnum = pitch.fnum;
			channel.block = pitch.block;
			return;
		}
		const tuning = tuningValueAt(state, channelIndex, state.channelCurrentNotes[channelIndex]);
		if (tuning === null) return;
		writeOpllPitch(opllTuningFrequency(tuning + offset), state.clockRate, channel);
	}

	/** Sends edits of the instrument to a note that already sounds, without moving it along */
	refreshSoundingRow(state, registerState) {
		for (let channelIndex = 0; channelIndex < registerState.channelCount; channelIndex++) {
			const channel = registerState.channels[channelIndex];
			const { instrument } = getChannelInstrument(state, channelIndex);
			if (!channel.key || !instrument) continue;
			const position = Math.max(0, state.instrumentPositions[channelIndex] - 1);
			const releaseTick = channelInstrumentReleaseTick(state, channelIndex);
			const row = sampleOpllMacroRow(instrument, position, releaseTick);
			this._writeLevels(state, channelIndex, channel, settingsOf(instrument), row);
		}
	}

	_processChannel(state, channelIndex, channel) {
		const { instrument } = getChannelInstrument(state, channelIndex);
		const muted = state.channelMuted[channelIndex];
		const halted = isChannelOnOffHalted(state, channelIndex);
		if (muted) channel.attenuation = OPLL_LEVEL_MAX;
		if (muted || !instrument || !(state.channelSoundEnabled[channelIndex] || halted)) {
			channel.key = false;
			return;
		}
		const position = state.instrumentPositions[channelIndex];
		const released = state.channelMacroReleased[channelIndex];
		const settings = settingsOf(instrument);
		const row = sampleOpllMacroRow(
			instrument,
			position,
			channelInstrumentReleaseTick(state, channelIndex)
		);
		const starts = state.channelKeyOn[channelIndex] || !channel.key;
		const retriggers = row.retrigger && position > 0;
		if (!released && (starts || retriggers)) channel.keyId = ++this.lastKeyId;
		state.channelKeyOn[channelIndex] = false;
		channel.key = !released;
		this._writeLevels(state, channelIndex, channel, settings, row);
		this._writePitch(state, channelIndex, channel, settings, row);
		if (!halted) state.instrumentPositions[channelIndex] = position + 1;
	}

	processInstruments(state, registerState) {
		for (let channelIndex = 0; channelIndex < registerState.channelCount; channelIndex++) {
			this._processChannel(state, channelIndex, registerState.channels[channelIndex]);
			advanceOpllEffectTables(state, channelIndex);
		}
		processChannelOnOffCounters(state, registerState.channelCount);
	}
}

export default OpllAudioDriver;
