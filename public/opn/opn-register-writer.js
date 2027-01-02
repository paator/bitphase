import {
	OPN_ALGORITHM_BYTE,
	OPN_EXTENDED_CHANNEL,
	OPN_EXTENDED_FNUM_REGISTERS,
	OPN_FM_CHANNEL_COUNT,
	OPN_LEVEL_BYTE,
	OPN_LEVEL_MAX,
	OPN_MODE_CSM,
	OPN_MODE_EXTENDED,
	OPN_OPERATOR_BYTES,
	OPN_OPERATOR_COUNT,
	OPN_OPERATOR_OFFSETS,
	OPN_REG_ALGORITHM,
	OPN_REG_BLOCK,
	OPN_REG_FNUM,
	OPN_REG_KEY,
	OPN_REG_MODE,
	OPN_REG_OPERATOR,
	OPN_REG_TIMER_A_HIGH,
	OPN_REG_TIMER_A_LOW,
	OPN_REGISTER_COUNT,
	OPN_TIMER_A_STEPS
} from './opn-constants.js';
import { isOpnCarrier } from './opn-algorithms.js';
import { YmfmKeyTracker } from '../ymfm/ymfm-key-tracker.js';

/** @typedef {import('./opn-register-state.js').OpnChannelState} OpnChannelState */

const ALGORITHM_MASK = 7;
const CSM_PERIOD_SCALE = 2 ** 21;
const LAST_OPERATOR = OPN_OPERATOR_COUNT - 1;
const OPN_VOICE_COUNT = OPN_FM_CHANNEL_COUNT * OPN_OPERATOR_COUNT;

export class OpnRegisterWriter {
	/** @param {(register: number, value: number) => void} write */
	constructor(write) {
		this.write = write;
		this.registers = new Int16Array(OPN_REGISTER_COUNT);
		this.keyedOperators = new Uint8Array(OPN_FM_CHANNEL_COUNT);
		this.keys = new YmfmKeyTracker(OPN_VOICE_COUNT);
		this.retiredIds = new Float64Array(OPN_VOICE_COUNT);
		this.extended = false;
		this.reset();
	}

	reset() {
		this.registers.fill(-1);
		this.keyedOperators.fill(0);
		this.keys.reset();
		this.retiredIds.fill(0);
		this.extended = false;
	}

	clocked() {
		this.keys.clocked();
	}

	/**
	 * @param {number} register
	 * @param {number} value
	 */
	_send(register, value) {
		this.registers[register] = value;
		this.write(register, value);
	}

	/**
	 * @param {number} register
	 * @param {number} value
	 */
	_set(register, value) {
		if (this.registers[register] !== value) this._send(register, value);
	}

	/**
	 * @param {number} channel
	 * @param {number} operators
	 */
	_setKey(channel, operators) {
		if (this.keyedOperators[channel] === operators) return;
		this.keyedOperators[channel] = operators;
		this._send(OPN_REG_KEY, (operators << 4) | channel);
	}

	/**
	 * @param {number} channel
	 * @param {number} operator
	 * @param {OpnChannelState} source
	 * @param {number} attenuation
	 */
	_writeOperator(channel, operator, { voice }, attenuation) {
		const register = OPN_REG_OPERATOR + OPN_OPERATOR_OFFSETS[operator] + channel;
		for (let byte = 0; byte < OPN_OPERATOR_BYTES; byte++) {
			const value = voice[operator * OPN_OPERATOR_BYTES + byte];
			this._set(
				register + byte * 0x10,
				byte === OPN_LEVEL_BYTE ? Math.min(OPN_LEVEL_MAX, value + attenuation) : value
			);
		}
	}

	/**
	 * @param {number} lowRegister
	 * @param {number} high
	 * @param {number} low
	 */
	_writePitchBytes(lowRegister, high, low) {
		const highRegister = lowRegister + OPN_REG_BLOCK - OPN_REG_FNUM;
		if (this.registers[highRegister] === high && this.registers[lowRegister] === low) return;
		this._send(highRegister, high);
		this._send(lowRegister, low);
	}

	/**
	 * @param {number} channel
	 * @param {number} operator
	 * @param {OpnChannelState} source
	 */
	_writePitch(channel, operator, { fnum, block }) {
		const isExtended = this.extended && channel === OPN_EXTENDED_CHANNEL;
		if (!isExtended && operator !== LAST_OPERATOR) return;
		const register = isExtended
			? OPN_EXTENDED_FNUM_REGISTERS[operator]
			: OPN_REG_FNUM + channel;
		this._writePitchBytes(register, (block << 3) | (fnum >> 8), fnum & 0xff);
	}

	_enterExtendedMode() {
		this.extended = true;
		const high = Math.max(0, this.registers[OPN_REG_BLOCK + OPN_EXTENDED_CHANNEL]);
		const low = Math.max(0, this.registers[OPN_REG_FNUM + OPN_EXTENDED_CHANNEL]);
		for (const register of OPN_EXTENDED_FNUM_REGISTERS) {
			this._writePitchBytes(register, high, low);
		}
		this._set(OPN_REG_MODE, OPN_MODE_EXTENDED);
	}

	/** @param {OpnChannelState} source */
	_writeTimer({ fnum, block }) {
		const samples = Math.round(CSM_PERIOD_SCALE / Math.max(1, fnum << block));
		const start = Math.max(0, OPN_TIMER_A_STEPS - samples);
		this._set(OPN_REG_TIMER_A_HIGH, start >> 2);
		this._set(OPN_REG_TIMER_A_LOW, start & 3);
	}

	/**
	 * @param {number} voice
	 * @param {OpnChannelState} channel
	 * @param {OpnChannelState} source
	 * @param {boolean} isCsm
	 */
	_keySource(voice, channel, source, isCsm) {
		if (isCsm) this.retiredIds[voice] = Math.max(channel.keyId, source.keyId);
		if (source.keyId <= this.retiredIds[voice]) return { key: false, keyId: source.keyId };
		this.retiredIds[voice] = source === channel ? 0 : source.keyId - 1;
		return source;
	}

	/**
	 * @param {number} index
	 * @param {OpnChannelState} channel
	 * @param {boolean} isCsm
	 * @returns {boolean}
	 */
	_applyChannel(index, channel, isCsm) {
		let waiting = false;
		let released = 0;
		let keyed = 0;
		/** @type {number[]} */
		const sounding = [];
		const sources = channel.operatorSources.map((taken) => taken ?? channel);
		sources.forEach((source, operator) => {
			const voice = index * OPN_OPERATOR_COUNT + operator;
			const key = this._keySource(voice, channel, source, isCsm);
			if (!(isCsm || key.key || this.keys.hasPlayed(voice))) return;
			const held = !isCsm && this.keys.holdsReleasedNote(voice, key);
			waiting = this.keys.update(voice, key) || waiting;
			const bit = 1 << operator;
			if (!this.keys.keyed[voice]) released |= bit;
			else keyed |= bit & source.operators;
			if (!held) sounding.push(operator);
		});
		this._setKey(index, this.keyedOperators[index] & ~released);
		if (sounding.length === 0) return waiting;
		const algorithm = channel.voice[OPN_ALGORITHM_BYTE];
		for (const operator of sounding) {
			const source = sources[operator];
			const isAttenuated =
				source !== channel || isOpnCarrier(algorithm & ALGORITHM_MASK, operator);
			const isMuted = isCsm && !((source.operators >> operator) & 1);
			const attenuation = isAttenuated ? source.attenuation : 0;
			this._writeOperator(index, operator, source, isMuted ? OPN_LEVEL_MAX : attenuation);
		}
		this._set(OPN_REG_ALGORITHM + index, algorithm);
		for (const operator of sounding) {
			this._writePitch(index, operator, sources[operator]);
		}
		this._setKey(index, keyed);
		return waiting;
	}

	/**
	 * @param {{ channels: OpnChannelState[] }} state
	 * @returns {boolean}
	 */
	apply({ channels }) {
		const extended = channels[OPN_EXTENDED_CHANNEL];
		const csmSource = extended?.key && extended.csmSource?.key ? extended.csmSource : null;
		const isExtended = csmSource || extended?.operatorSources.some(Boolean);
		if (isExtended && !this.extended) this._enterExtendedMode();
		if (this.extended && !csmSource) this._set(OPN_REG_MODE, OPN_MODE_EXTENDED);
		let waiting = false;
		for (let index = 0; index < OPN_FM_CHANNEL_COUNT; index++) {
			const channel = channels[index];
			const isCsm = csmSource !== null && channel === extended;
			if (channel) waiting = this._applyChannel(index, channel, isCsm) || waiting;
		}
		if (csmSource) {
			this._writeTimer(csmSource);
			this._set(OPN_REG_MODE, OPN_MODE_CSM);
		}
		return waiting;
	}

	/** @returns {number[]} */
	getRegisters() {
		return Array.from(this.registers, (value) => Math.max(0, value));
	}
}
