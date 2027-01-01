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
	OPLL_FM_CHANNEL_COUNT,
	OPLL_LEVEL_MAX,
	OPLL_MODULATOR_LEVEL_MAX
} from './opll-constants.js';
import {
	advanceOpllEffectTables,
	advanceSharedOpllEffectTables,
	applyOpllVoiceEffects,
	opllDrumsSwitchedOff,
	processOpllEffects
} from './opll-effects.js';
import {
	normalizeOpllInstrument,
	OPLL_DRUMS_PATCH,
	opllBytesFromVoice,
	opllDrumOfNote
} from './opll-patch.js';
import { opllTuningFrequency, writeOpllPitch } from './opll-pitch.js';
import { opllDrumPitch } from './opll-register-writer.js';
import { applyOpllVoiceMacros, sampleOpllMacroRow } from './opll-worklet-macros.js';

const MODULATOR_LEVEL_BYTE = 2;
const MODULATOR_LEVEL_MASK = 0x3f;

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
		this.drumsOff = false;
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

	_hardwareChannel(channelIndex) {
		return this.resolveHardwareChannel?.(channelIndex) ?? channelIndex;
	}

	/** @returns {number} */
	_drumIndex(channelIndex) {
		if (!this.drumMode || this.drumsOff) return -1;
		return Math.max(-1, this._hardwareChannel(channelIndex) - OPLL_DRUM_MODE_FM_CHANNEL_COUNT);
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

	_writeDrumChoice(state, channelIndex, channel, settings, starts) {
		const picksDrum =
			settings.patch === OPLL_DRUMS_PATCH &&
			!this.drumMode &&
			this._hardwareChannel(channelIndex) >= OPLL_DRUM_MODE_FM_CHANNEL_COUNT;
		if (!picksDrum) channel.drum = -1;
		else if (starts || channel.drum < 0) {
			channel.drum = opllDrumOfNote(state.channelCurrentNotes[channelIndex]);
		}
	}

	_writeLevels(state, channelIndex, channel, settings, row) {
		const halted = isChannelOnOffHalted(state, channelIndex);
		channel.attenuation = halted
			? OPLL_LEVEL_MAX
			: opllAttenuation(
					state.channelPatternVolumes[channelIndex],
					Math.min(
						OPLL_LEVEL_MAX,
						row.volume + state.channelAmplitudeSliding[channelIndex]
					)
				);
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
		applyOpllVoiceMacros(channel.voice, row);
		applyOpllVoiceEffects(state, channelIndex, channel.voice);
	}

	_slideAmplitude(state, channelIndex, row) {
		const slide = state.channelAmplitudeSliding[channelIndex] + row.amplitudeSlide;
		state.channelAmplitudeSliding[channelIndex] = Math.max(
			-OPLL_LEVEL_MAX,
			Math.min(OPLL_LEVEL_MAX, slide)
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

	_writePitch(state, channelIndex, channel, settings, row) {
		const drum = channel.drum >= 0 ? channel.drum : this._drumIndex(channelIndex);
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

	refreshSoundingRow(state, registerState) {
		for (let channelIndex = 0; channelIndex < registerState.channelCount; channelIndex++) {
			const channel = registerState.channels[channelIndex];
			const { instrument } = getChannelInstrument(state, channelIndex);
			if (!channel.key || !instrument) continue;
			const position = Math.max(0, state.instrumentPositions[channelIndex] - 1);
			const releaseTick = channelInstrumentReleaseTick(state, channelIndex);
			const row = sampleOpllMacroRow(instrument, position, releaseTick);
			const settings = settingsOf(instrument);
			this._writeDrumChoice(state, channelIndex, channel, settings, false);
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
		const triggers = !released && (starts || retriggers);
		if (triggers) channel.keyId = ++this.lastKeyId;
		this._writeDrumChoice(state, channelIndex, channel, settings, triggers);
		state.channelKeyOn[channelIndex] = false;
		channel.key = !released;
		if (!halted) this._slideAmplitude(state, channelIndex, row);
		this._writeLevels(state, channelIndex, channel, settings, row);
		this._writePitch(state, channelIndex, channel, settings, row);
		if (!halted) state.instrumentPositions[channelIndex] = position + 1;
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
		for (let channelIndex = 0; channelIndex < registerState.channelCount; channelIndex++) {
			this._processChannel(state, channelIndex, registerState.channels[channelIndex]);
			advanceOpllEffectTables(state, channelIndex);
		}
		advanceSharedOpllEffectTables(state);
		processChannelOnOffCounters(state, registerState.channelCount);
	}
}

export default OpllAudioDriver;
