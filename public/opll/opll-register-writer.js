import {
	OPLL_DRUM_MODE_FM_CHANNEL_COUNT,
	OPLL_FM_CHANNEL_COUNT,
	OPLL_LEVEL_MAX,
	OPLL_REG_BLOCK,
	OPLL_REG_FNUM,
	OPLL_REG_PATCH,
	OPLL_REG_RHYTHM,
	OPLL_REGISTER_COUNT,
	OPLL_RHYTHM_ENABLE,
	OPLL_VOICE_COUNT
} from './opll-constants.js';
import { createOpllChannel } from './opll-register-state.js';

/** @typedef {import('./opll-register-state.js').OpllChannelState} OpllChannelState */

const DRUM_FIRST = OPLL_DRUM_MODE_FM_CHANNEL_COUNT;
const BASS_DRUM = DRUM_FIRST;
const SNARE = DRUM_FIRST + 1;
const TOM = DRUM_FIRST + 2;
const CYMBAL = DRUM_FIRST + 3;
const HI_HAT = DRUM_FIRST + 4;
const DRUM_KEY_BITS = [0x10, 0x08, 0x04, 0x02, 0x01];
const SILENT_PATCH = 0x10 | OPLL_LEVEL_MAX;

const SILENT_CHANNEL = createOpllChannel();

export const OPLL_DRUM_PITCHES = [
	{ fnum: 0x120, block: 2 },
	{ fnum: 0x150, block: 2 },
	{ fnum: 0x1c0, block: 0 }
];

/** @param {number} drum */
export function opllDrumPitch(drum) {
	if (drum === 0) return OPLL_DRUM_PITCHES[0];
	return OPLL_DRUM_PITCHES[drum === SNARE - DRUM_FIRST || drum === HI_HAT - DRUM_FIRST ? 1 : 2];
}

export class OpllRegisterWriter {
	/** @param {(register: number, value: number) => void} write */
	constructor(write) {
		this.write = write;
		this.drumMode = false;
		this.registers = new Int16Array(OPLL_REGISTER_COUNT);
		this.playingIds = new Float64Array(OPLL_VOICE_COUNT);
		this.keyed = new Uint8Array(OPLL_VOICE_COUNT);
		this.released = new Uint8Array(OPLL_VOICE_COUNT);
		this.drumsOff = false;
		this.borrowed = false;
		this.drumChannels = new Int8Array(DRUM_KEY_BITS.length);
		this.cutIds = new Float64Array(OPLL_FM_CHANNEL_COUNT);
		this.latestId = 0;
		/** @type {OpllChannelState[]} */
		this.borrowedChannels = [];
		this.reset();
	}

	reset() {
		this.registers.fill(-1);
		this.playingIds.fill(0);
		this.keyed.fill(0);
		this.released.fill(0);
		this.drumsOff = false;
		this.borrowed = false;
		this.drumChannels.fill(-1);
		this.cutIds.fill(-1);
		this.latestId = 0;
		this.borrowedChannels = Array.from({ length: OPLL_VOICE_COUNT }, createOpllChannel);
	}

	/** @param {boolean} enabled */
	setDrumMode(enabled) {
		if (this.drumMode === enabled) return;
		this.drumMode = enabled;
		this.reset();
	}

	clocked() {
		this.released.fill(0);
	}

	/**
	 * @param {number} register
	 * @param {number} value
	 */
	_set(register, value) {
		if (this.registers[register] === value) return;
		this.registers[register] = value;
		this.write(register, value);
	}

	/**
	 * @param {number} channel
	 * @param {OpllChannelState} source
	 * @returns {boolean}
	 */
	_updateKey(channel, source) {
		if (!source.key) {
			if (this.keyed[channel]) this.released[channel] = 1;
			this.keyed[channel] = 0;
			return false;
		}
		if (this.playingIds[channel] === source.keyId && this.keyed[channel]) return false;
		if (this.keyed[channel]) {
			this.keyed[channel] = 0;
			this.released[channel] = 1;
		}
		if (this.released[channel]) return true;
		this.keyed[channel] = 1;
		this.playingIds[channel] = source.keyId;
		return false;
	}

	/**
	 * @param {number} channel
	 * @param {OpllChannelState} source
	 */
	_holdsReleasedNote(channel, source) {
		return !source.key && source.keyId !== this.playingIds[channel];
	}

	/**
	 * @param {OpllChannelState[]} channels
	 * @param {number} fmCount
	 */
	_writeVoice(channels, fmCount) {
		let latest = null;
		for (let channel = 0; channel < fmCount; channel++) {
			const source = channels[channel];
			if (
				source?.key &&
				source.drum < 0 &&
				source.patch === 0 &&
				!(latest && latest.keyId > source.keyId)
			) {
				latest = source;
			}
		}
		if (!latest) return;
		for (let index = 0; index < 8; index++) this._set(index, latest.voice[index]);
	}

	/**
	 * @param {number} register
	 * @param {OpllChannelState | undefined} first
	 * @param {OpllChannelState | undefined} second
	 * @param {{ fnum: number, block: number }} fallback
	 */
	_writeDrumPitch(register, first, second, fallback) {
		/** @type {OpllChannelState | null} */
		let latest = null;
		if (first?.key) latest = first;
		if (second?.key && !(latest && latest.keyId > second.keyId)) latest = second;
		if (!latest && this.registers[OPLL_REG_FNUM + register] >= 0) return;
		this._writePitch(register, latest ?? fallback);
	}

	/**
	 * @param {number} channel
	 * @param {{ fnum: number, block: number }} pitch
	 */
	_writePitch(channel, pitch) {
		this._set(OPLL_REG_FNUM + channel, pitch.fnum & 0xff);
		this._set(OPLL_REG_BLOCK + channel, (pitch.block << 1) | (pitch.fnum >> 8));
	}

	/** @param {OpllChannelState[]} channels */
	_writeDrums(channels) {
		let waiting = false;
		let keys = OPLL_RHYTHM_ENABLE;
		for (let drum = 0; drum < DRUM_KEY_BITS.length; drum++) {
			const source = channels[DRUM_FIRST + drum];
			if (!source) continue;
			waiting = this._updateKey(DRUM_FIRST + drum, source) || waiting;
			if (this.keyed[DRUM_FIRST + drum]) keys |= DRUM_KEY_BITS[drum];
		}
		/** @param {number} channel */
		const level = (channel) => channels[channel]?.attenuation ?? 15;
		this._writeDrumPitch(6, channels[BASS_DRUM], undefined, OPLL_DRUM_PITCHES[0]);
		this._writeDrumPitch(7, channels[SNARE], channels[HI_HAT], OPLL_DRUM_PITCHES[1]);
		this._writeDrumPitch(8, channels[TOM], channels[CYMBAL], OPLL_DRUM_PITCHES[2]);
		this._set(OPLL_REG_PATCH + 6, level(BASS_DRUM));
		this._set(OPLL_REG_PATCH + 7, (level(HI_HAT) << 4) | level(SNARE));
		this._set(OPLL_REG_PATCH + 8, (level(TOM) << 4) | level(CYMBAL));
		this._set(OPLL_REG_RHYTHM, keys);
		return waiting;
	}

	/** @param {OpllChannelState[]} channels */
	_chooseBorrowing(channels) {
		let borrowed = this.borrowed;
		for (let channel = DRUM_FIRST; channel < OPLL_FM_CHANNEL_COUNT; channel++) {
			const source = channels[channel];
			if (!source?.key || source.keyId <= this.latestId) continue;
			this.latestId = source.keyId;
			borrowed = source.drum >= 0;
		}
		if (borrowed === this.borrowed) return;
		this.borrowed = borrowed;
		this._switchRhythm(borrowed);
	}

	/** @param {boolean} toDrums */
	_switchRhythm(toDrums) {
		const wasKeyed = [this.keyed, this.released].some((voices) =>
			voices.subarray(DRUM_FIRST).includes(1)
		);
		for (let voice = DRUM_FIRST; voice < OPLL_VOICE_COUNT; voice++) {
			this.keyed[voice] = 0;
			this.playingIds[voice] = 0;
			this.released[voice] = wasKeyed ? 1 : 0;
			this.borrowedChannels[voice].key = false;
			this.borrowedChannels[voice].keyId = 0;
			this.borrowedChannels[voice].attenuation = OPLL_LEVEL_MAX;
		}
		if (!toDrums) this._set(OPLL_REG_RHYTHM, 0);
		OPLL_DRUM_PITCHES.forEach((pitch, index) => {
			const channel = DRUM_FIRST + index;
			this._set(OPLL_REG_PATCH + channel, SILENT_PATCH);
			if (toDrums) this._writePitch(channel, pitch);
		});
	}

	/** @param {OpllChannelState[]} channels */
	_borrowDrums(channels) {
		for (let channel = DRUM_FIRST; channel < OPLL_FM_CHANNEL_COUNT; channel++) {
			const source = channels[channel];
			if (!source || source.drum < 0 || source.keyId === this.cutIds[channel]) continue;
			const drum = this.borrowedChannels[DRUM_FIRST + source.drum];
			if (source.keyId < drum.keyId) continue;
			drum.key = source.key;
			drum.keyId = source.keyId;
			drum.attenuation = source.attenuation;
			drum.fnum = source.fnum;
			drum.block = source.block;
			this.drumChannels[source.drum] = channel;
		}
	}

	/** @param {OpllChannelState[]} channels */
	_cutOtherNotes(channels) {
		for (let channel = DRUM_FIRST; channel < OPLL_FM_CHANNEL_COUNT; channel++) {
			const source = channels[channel];
			if (source?.key && source.drum >= 0 !== this.borrowed)
				this.cutIds[channel] = source.keyId;
		}
	}

	/**
	 * @param {{ channels: OpllChannelState[], drumsOff?: boolean }} state
	 * @returns {boolean}
	 */
	apply(state) {
		const channels = state.channels;
		if (this.drumMode) {
			const drumsOff = state.drumsOff === true;
			if (drumsOff !== this.drumsOff) {
				this.drumsOff = drumsOff;
				this._switchRhythm(!drumsOff);
			}
		} else {
			this._chooseBorrowing(channels);
			this._cutOtherNotes(channels);
		}
		const { playsDrums } = this;
		const fmCount = playsDrums ? OPLL_DRUM_MODE_FM_CHANNEL_COUNT : OPLL_FM_CHANNEL_COUNT;
		let waiting = false;
		if (!playsDrums) this._set(OPLL_REG_RHYTHM, 0);
		this._writeVoice(channels, fmCount);
		for (let channel = 0; channel < fmCount; channel++) {
			const source = channels[channel];
			if (!source) continue;
			const isSilent = source.drum >= 0 || source.keyId === this.cutIds[channel];
			const held = isSilent || this._holdsReleasedNote(channel, source);
			waiting = this._updateKey(channel, isSilent ? SILENT_CHANNEL : source) || waiting;
			const key = this.keyed[channel] ? 0x10 : 0;
			if (held) {
				const current = Math.max(0, this.registers[OPLL_REG_BLOCK + channel]);
				this._set(OPLL_REG_BLOCK + channel, current & ~0x10);
				continue;
			}
			this._set(OPLL_REG_FNUM + channel, source.fnum & 0xff);
			this._set(OPLL_REG_PATCH + channel, ((source.patch & 15) << 4) | source.attenuation);
			this._set(
				OPLL_REG_BLOCK + channel,
				(source.sustain ? 0x20 : 0) | key | (source.block << 1) | (source.fnum >> 8)
			);
		}
		if (this.borrowed) {
			this._borrowDrums(channels);
			return this._writeDrums(this.borrowedChannels) || waiting;
		}
		if (playsDrums) waiting = this._writeDrums(channels) || waiting;
		return waiting;
	}

	/** @returns {boolean} */
	get playsDrums() {
		return this.drumMode ? !this.drumsOff : this.borrowed;
	}

	/** @param {Float32Array} voices */
	assignDrumVoices(voices) {
		if (!this.borrowed) return;
		const drums = voices.slice(DRUM_FIRST);
		voices.fill(0, DRUM_FIRST);
		drums.forEach((sample, drum) => {
			const channel = this.drumChannels[drum];
			if (channel >= 0) voices[channel] += sample;
		});
	}

	/** @returns {number[]} */
	getRegisters() {
		return Array.from(this.registers, (value) => (value < 0 ? 0 : value));
	}
}
