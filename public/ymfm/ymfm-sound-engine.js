import { PolyphaseResampler } from '../audio/polyphase-resampler.js';

const DC_POLE = 0.9995;

/**
 * @typedef {{
 *   name: string,
 *   ymfmType: number,
 *   voiceCount: number,
 *   clockDivider: number,
 *   voicePeak: number,
 *   outputGain: number
 * }} YmfmChip
 */

/**
 * @template RegisterState
 * @typedef {{
 *   apply(registerState: RegisterState): boolean,
 *   clocked(): void,
 *   reset(): void,
 *   getRegisters(): number[]
 * }} YmfmRegisterWriter
 */

/**
 * @template RegisterState
 * @template {YmfmRegisterWriter<RegisterState>} Writer
 */
export class YmfmSoundEngine {
	output = new Int32Array();

	/**
	 * @param {any} wasmModule
	 * @param {YmfmChip} chip
	 * @param {(write: (register: number, value: number) => void) => Writer} createWriter
	 * @param {{ clockRate: number, sampleRate: number, separateVoices?: boolean, outputLevel?: number }} options
	 */
	constructor(
		wasmModule,
		chip,
		createWriter,
		{ clockRate, sampleRate, separateVoices = false, outputLevel = 1 }
	) {
		this.wasm = wasmModule;
		this.chip = chip;
		this.separateVoices = separateVoices;
		this.signalCount = separateVoices ? chip.voiceCount : 1;
		this.chipPtr = wasmModule.ymfm_create(chip.ymfmType);
		if (!this.chipPtr) throw new Error(`ymfm did not create a ${chip.name}`);
		this.outputPtr = wasmModule.malloc(chip.voiceCount * 4);
		if (!this.outputPtr) throw new Error('ymfm wasm is out of memory');
		this.resampler = new PolyphaseResampler(this.signalCount);
		this._bindMemory();
		this.voices = new Float32Array(chip.voiceCount);
		this.exportVoices = new Float32Array(chip.voiceCount);
		this.dcInput = new Float64Array(this.signalCount);
		this.dcOutput = new Float64Array(this.signalCount);
		this.writer = createWriter((register, value) => {
			this.wasm.ymfm_write(this.chipPtr, 0, register);
			this.wasm.ymfm_write(this.chipPtr, 1, value);
		});
		/** @type {RegisterState | null} */
		this.registerState = null;
		this.keysWaiting = false;
		this.clockRate = clockRate;
		this.sampleRate = sampleRate;
		this.outputGain = chip.outputGain * outputLevel;
		this._configureResampler();
		this.reset();
	}

	_bindMemory() {
		const { wasm } = this;
		this.buffer = wasm.memory.buffer;
		this.output = new Int32Array(this.buffer, this.outputPtr, this.chip.voiceCount);
	}

	_configureResampler() {
		this.resampler.configure(this.clockRate / this.chip.clockDivider, this.sampleRate);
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

	/** @param {number} outputLevel */
	setOutputLevel(outputLevel) {
		this.outputGain = this.chip.outputGain * outputLevel;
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

	/** @param {RegisterState} registerState */
	apply(registerState) {
		this.registerState = registerState;
		this.keysWaiting = this.writer.apply(registerState);
	}

	getRegisters() {
		return this.writer.getRegisters();
	}

	/**
	 * @param {number} _voice
	 * @returns {number}
	 */
	_voicePeak(_voice) {
		return this.chip.voicePeak;
	}

	/** @param {Float32Array} _voices */
	_assignVoicesToChannels(_voices) {}

	_clockChip() {
		this.wasm.ymfm_generate(this.chipPtr, this.outputPtr, 1);
		const { output, resampler, outputGain } = this;
		const { voiceCount } = this.chip;
		if (this.separateVoices) {
			for (let voice = 0; voice < voiceCount; voice++) {
				resampler.source[voice] = output[voice] * outputGain;
			}
		} else {
			let sum = 0;
			for (let voice = 0; voice < voiceCount; voice++) sum += output[voice];
			resampler.source[0] = sum * outputGain;
		}
		resampler.push();
		this.writer.clocked();
		if (this.keysWaiting && this.registerState) {
			this.keysWaiting = this.writer.apply(this.registerState);
		}
	}

	_readVoices() {
		for (let voice = 0; voice < this.voices.length; voice++) {
			this.voices[voice] = this.output[voice] / this._voicePeak(voice);
		}
		this._assignVoicesToChannels(this.voices);
	}

	_removeOffset(signal) {
		const input = this.resampler.output[signal];
		const output = input - this.dcInput[signal] + DC_POLE * this.dcOutput[signal];
		this.dcInput[signal] = input;
		this.dcOutput[signal] = output;
		return output;
	}

	/** @returns {number} */
	generate() {
		if (this.buffer !== this.wasm.memory.buffer) this._bindMemory();
		const needed = this.resampler.advance();
		for (let i = 0; i < needed; i++) this._clockChip();
		if (needed > 0) this._readVoices();
		this.resampler.resample();
		if (!this.separateVoices) return this._removeOffset(0);
		let mix = 0;
		for (let voice = 0; voice < this.exportVoices.length; voice++) {
			const sample = this._removeOffset(voice);
			this.exportVoices[voice] = sample;
			mix += sample;
		}
		this._assignVoicesToChannels(this.exportVoices);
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
