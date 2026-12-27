export const OPLL_WAVEFORM_FRAME = 512;

/** Keeps the latest samples and the peak of every voice for oscilloscopes and level bars */
export class OpllVoiceMonitor {
	/** @param {number} voiceCount */
	constructor(voiceCount) {
		this.buffers = Array.from(
			{ length: voiceCount },
			() => new Float32Array(OPLL_WAVEFORM_FRAME)
		);
		this.peaks = new Float32Array(voiceCount);
		this.position = 0;
	}

	reset() {
		for (const buffer of this.buffers) buffer.fill(0);
		this.peaks.fill(0);
		this.position = 0;
	}

	/** @param {ArrayLike<number>} voices */
	write(voices) {
		const { buffers, peaks, position } = this;
		for (let voice = 0; voice < buffers.length; voice++) {
			const sample = voices[voice];
			buffers[voice][position] = sample;
			const level = sample < 0 ? -sample : sample;
			if (level > peaks[voice]) peaks[voice] = level;
		}
		this.position = (position + 1) % OPLL_WAVEFORM_FRAME;
	}

	/** @param {number} voiceCount */
	snapshot(voiceCount) {
		return this.buffers.slice(0, voiceCount).map((buffer) => {
			const ordered = new Float32Array(OPLL_WAVEFORM_FRAME);
			ordered.set(buffer.subarray(this.position));
			ordered.set(buffer.subarray(0, this.position), OPLL_WAVEFORM_FRAME - this.position);
			return ordered;
		});
	}

	/** Returns the peaks since the last call */
	takePeaks() {
		const peaks = Array.from(this.peaks);
		this.peaks.fill(0);
		return peaks;
	}
}
