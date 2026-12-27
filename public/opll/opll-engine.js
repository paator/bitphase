import {
	OPLL_CLOCK_DIVIDER,
	OPLL_DRUM_MODE_FM_CHANNEL_COUNT,
	OPLL_DRUM_PEAK,
	OPLL_FM_PEAK,
	OPLL_NTSC_CLOCK,
	OPLL_OUTPUT_GAIN,
	OPLL_VOICE_COUNT,
	YMFM_TYPE_YM2413_VOICES
} from './opll-constants.js';
import { OpllRegisterWriter } from './opll-register-writer.js';
import { PolyphaseResampler } from '../audio/polyphase-resampler.js';

/** Waves that never go below zero leave an offset, which the real output capacitor removes */
const DC_POLE = 0.9995;

/**
 * Runs ymfm's YM2413 at its own rate and resamples it to the output rate.
 *
 * Playback needs only the mix, so one signal goes through the resampler. Stem export asks for
 * separateVoices, which resamples every voice.
 */
export class OpllSoundEngine {
	output = new Int32Array();

	/**
	 * @param {any} wasmModule
	 * @param {{ clockRate?: number, sampleRate: number, separateVoices?: boolean }} options
	 */
	constructor(wasmModule, { clockRate = OPLL_NTSC_CLOCK, sampleRate, separateVoices = false }) {
		this.wasm = wasmModule;
		this.separateVoices = separateVoices;
		this.signalCount = separateVoices ? OPLL_VOICE_COUNT : 1;
		this.chipPtr = wasmModule.ymfm_create(YMFM_TYPE_YM2413_VOICES);
		if (!this.chipPtr) throw new Error('ymfm did not create a YM2413');
		this.outputPtr = wasmModule.malloc(OPLL_VOICE_COUNT * 4);
		if (!this.outputPtr) throw new Error('ymfm wasm is out of memory');
		this.resampler = new PolyphaseResampler(this.signalCount);
		this._bindMemory();
		/** Level of each voice between -1 and 1, for oscilloscopes */
		this.voices = new Float32Array(OPLL_VOICE_COUNT);
		this.exportVoices = new Float32Array(OPLL_VOICE_COUNT);
		this.dcInput = new Float64Array(this.signalCount);
		this.dcOutput = new Float64Array(this.signalCount);
		this.writer = new OpllRegisterWriter((register, value) => {
			this.wasm.ymfm_write(this.chipPtr, 0, register);
			this.wasm.ymfm_write(this.chipPtr, 1, value);
		});
		this.registerState = null;
		this.keysWaiting = false;
		this.clockRate = clockRate;
		this.sampleRate = sampleRate;
		this._configureResampler();
		this.reset();
	}

	_bindMemory() {
		const { wasm } = this;
		this.buffer = wasm.memory.buffer;
		this.output = new Int32Array(this.buffer, this.outputPtr, OPLL_VOICE_COUNT);
	}

	_configureResampler() {
		this.resampler.configure(this.clockRate / OPLL_CLOCK_DIVIDER, this.sampleRate);
	}

	/** @param {number} clockRate */
	setClockRate(clockRate) {
		if (!(clockRate > 0) || clockRate === this.clockRate) return;
		this.clockRate = clockRate;
		this._configureResampler();
	}

	/** @param {number} sampleRate */
	setSampleRate(sampleRate) {
		if (!(sampleRate > 0) || sampleRate === this.sampleRate) return;
		this.sampleRate = sampleRate;
		this._configureResampler();
	}

	/** @param {boolean} enabled */
	setDrumMode(enabled) {
		if (this.writer.drumMode === enabled) return;
		this.writer.setDrumMode(enabled);
		this.reset();
	}

	reset() {
		this.wasm.ymfm_reset(this.chipPtr);
		this.resampler.reset();
		this.writer.reset();
		this.registerState = null;
		this.keysWaiting = false;
		this.voices.fill(0);
		this.exportVoices.fill(0);
		this.dcInput.fill(0);
		this.dcOutput.fill(0);
	}

	/** @param {import('./opll-register-state.js').default} registerState */
	apply(registerState) {
		this.registerState = registerState;
		this.keysWaiting = this.writer.apply(registerState);
	}

	getRegisters() {
		return this.writer.getRegisters();
	}

	_clockChip() {
		this.wasm.ymfm_generate(this.chipPtr, this.outputPtr, 1);
		const { output, resampler } = this;
		if (this.separateVoices) {
			for (let voice = 0; voice < OPLL_VOICE_COUNT; voice++) {
				resampler.source[voice] = output[voice] * OPLL_OUTPUT_GAIN;
			}
		} else {
			let sum = 0;
			for (let voice = 0; voice < OPLL_VOICE_COUNT; voice++) sum += output[voice];
			resampler.source[0] = sum * OPLL_OUTPUT_GAIN;
		}
		resampler.push();
		this.writer.clocked();
		if (this.keysWaiting && this.registerState) {
			this.keysWaiting = this.writer.apply(this.registerState);
		}
	}

	_readVoices() {
		const drums = this.writer.drumMode ? OPLL_DRUM_MODE_FM_CHANNEL_COUNT : OPLL_VOICE_COUNT;
		for (let voice = 0; voice < OPLL_VOICE_COUNT; voice++) {
			this.voices[voice] =
				this.output[voice] / (voice < drums ? OPLL_FM_PEAK : OPLL_DRUM_PEAK);
		}
	}

	_removeOffset(signal) {
		const input = this.resampler.output[signal];
		const output = input - this.dcInput[signal] + DC_POLE * this.dcOutput[signal];
		this.dcInput[signal] = input;
		this.dcOutput[signal] = output;
		return output;
	}

	/** @returns {number} the next output sample; the chip is mono */
	generate() {
		if (this.buffer !== this.wasm.memory.buffer) this._bindMemory();
		const needed = this.resampler.advance();
		for (let i = 0; i < needed; i++) this._clockChip();
		if (needed > 0) this._readVoices();
		this.resampler.resample();
		if (!this.separateVoices) return this._removeOffset(0);
		let mix = 0;
		for (let voice = 0; voice < OPLL_VOICE_COUNT; voice++) {
			const sample = this._removeOffset(voice);
			this.exportVoices[voice] = sample;
			mix += sample;
		}
		return mix;
	}

	dispose() {
		if (!this.chipPtr) return;
		this.wasm.free(this.outputPtr);
		this.wasm.ymfm_delete(this.chipPtr);
		this.chipPtr = 0;
		this.outputPtr = 0;
	}
}

export default OpllSoundEngine;
