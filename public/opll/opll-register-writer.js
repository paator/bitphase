import {
	OPLL_DRUM_MODE_FM_CHANNEL_COUNT,
	OPLL_FM_CHANNEL_COUNT,
	OPLL_REG_BLOCK,
	OPLL_REG_FNUM,
	OPLL_REG_PATCH,
	OPLL_REG_RHYTHM,
	OPLL_REGISTER_COUNT,
	OPLL_RHYTHM_ENABLE,
	OPLL_VOICE_COUNT
} from './opll-constants.js';

/** @typedef {import('./opll-register-state.js').OpllChannelState} OpllChannelState */

const DRUM_FIRST = OPLL_DRUM_MODE_FM_CHANNEL_COUNT;
const BASS_DRUM = DRUM_FIRST;
const SNARE = DRUM_FIRST + 1;
const TOM = DRUM_FIRST + 2;
const CYMBAL = DRUM_FIRST + 3;
const HI_HAT = DRUM_FIRST + 4;
const DRUM_KEY_BITS = [0x10, 0x08, 0x04, 0x02, 0x01];

/** The drums share the pitch of FM channels 7-9, with the values from the YM2413 manual */
export const OPLL_DRUM_PITCHES = [
	{ fnum: 0x120, block: 2 },
	{ fnum: 0x150, block: 2 },
	{ fnum: 0x1c0, block: 0 }
];

/** @param {number} drum index of the drum channel, 0 for the bass drum */
export function opllDrumPitch(drum) {
	if (drum === 0) return OPLL_DRUM_PITCHES[0];
	return OPLL_DRUM_PITCHES[drum === SNARE - DRUM_FIRST || drum === HI_HAT - DRUM_FIRST ? 1 : 2];
}

/**
 * Turns channel states into register writes, and sends only what changed.
 *
 * The chip starts a note when a key bit goes from 0 to 1 between two of its own samples. A note
 * that follows a sounding one therefore needs the key bit cleared first, and one chip sample
 * before the bit is set again: apply() returns true while such notes wait. Clock the chip, then
 * call clocked() and apply() again.
 */
export class OpllRegisterWriter {
	/** @param {(register: number, value: number) => void} write */
	constructor(write) {
		this.write = write;
		this.drumMode = false;
		this.registers = new Int16Array(OPLL_REGISTER_COUNT);
		this.playingIds = new Float64Array(OPLL_VOICE_COUNT);
		this.keyed = new Uint8Array(OPLL_VOICE_COUNT);
		this.released = new Uint8Array(OPLL_VOICE_COUNT);
		this.reset();
	}

	/** Forgets the register values, so the next apply() writes all of them */
	reset() {
		this.registers.fill(-1);
		this.playingIds.fill(0);
		this.keyed.fill(0);
		this.released.fill(0);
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
	 * @returns {boolean} whether the note still waits for its key-on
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
	 * A silent channel that never played keeps the registers of the note that rings out
	 *
	 * @param {number} channel
	 * @param {OpllChannelState} source
	 */
	_holdsReleasedNote(channel, source) {
		return !source.key && source.keyId !== this.playingIds[channel];
	}

	/**
	 * The chip has one custom voice, so the latest note that uses it decides what it holds
	 *
	 * @param {OpllChannelState[]} channels
	 * @param {number} fmCount
	 */
	_writeVoice(channels, fmCount) {
		let latest = null;
		for (let channel = 0; channel < fmCount; channel++) {
			const source = channels[channel];
			if (source?.key && source.patch === 0 && !(latest && latest.keyId > source.keyId)) {
				latest = source;
			}
		}
		if (!latest) return;
		for (let index = 0; index < 8; index++) this._set(index, latest.voice[index]);
	}

	/**
	 * Two drums can share one pitch, and the latest one that plays decides it
	 *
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
		const pitch = latest ?? fallback;
		this._set(OPLL_REG_FNUM + register, pitch.fnum & 0xff);
		this._set(OPLL_REG_BLOCK + register, (pitch.block << 1) | (pitch.fnum >> 8));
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

	/**
	 * @param {{ channels: OpllChannelState[] }} state
	 * @returns {boolean} whether notes wait for the chip to be clocked
	 */
	apply(state) {
		const channels = state.channels;
		const fmCount = this.drumMode ? OPLL_DRUM_MODE_FM_CHANNEL_COUNT : OPLL_FM_CHANNEL_COUNT;
		let waiting = false;
		if (!this.drumMode) this._set(OPLL_REG_RHYTHM, 0);
		this._writeVoice(channels, fmCount);
		for (let channel = 0; channel < fmCount; channel++) {
			const source = channels[channel];
			if (!source) continue;
			const held = this._holdsReleasedNote(channel, source);
			waiting = this._updateKey(channel, source) || waiting;
			const key = this.keyed[channel] ? 0x10 : 0;
			if (held) {
				const current = Math.max(0, this.registers[OPLL_REG_BLOCK + channel]);
				this._set(OPLL_REG_BLOCK + channel, current & ~0x10);
				continue;
			}
			this._set(OPLL_REG_FNUM + channel, source.fnum & 0xff);
			this._set(OPLL_REG_PATCH + channel, (source.patch << 4) | source.attenuation);
			this._set(
				OPLL_REG_BLOCK + channel,
				(source.sustain ? 0x20 : 0) | key | (source.block << 1) | (source.fnum >> 8)
			);
		}
		if (this.drumMode) waiting = this._writeDrums(channels) || waiting;
		return waiting;
	}

	/** @returns {number[]} */
	getRegisters() {
		return Array.from(this.registers, (value) => (value < 0 ? 0 : value));
	}
}
