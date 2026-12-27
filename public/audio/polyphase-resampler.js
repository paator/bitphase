const TAPS = 64;
const PHASES = 256;
const KAISER_BETA = 8;

/** Modified Bessel function of the first kind, order zero */
function besselI0(x) {
	let sum = 1;
	let term = 1;
	for (let k = 1; term > sum * 1e-12; k++) {
		term *= (x / (2 * k)) ** 2;
		sum += term;
	}
	return sum;
}

const WINDOW_PEAK = besselI0(KAISER_BETA);

function windowedSinc(distance, cutoff) {
	const edge = distance / (TAPS / 2);
	if (Math.abs(edge) >= 1) return 0;
	const window = besselI0(KAISER_BETA * Math.sqrt(1 - edge * edge)) / WINDOW_PEAK;
	const angle = Math.PI * distance;
	return window * (distance === 0 ? 2 * cutoff : Math.sin(2 * cutoff * angle) / angle);
}

/**
 * Filter weights for each position between two input samples, one row of TAPS per phase.
 *
 * @param {number} cutoff in cycles per input sample
 */
function designFilter(cutoff) {
	const filter = new Float64Array((PHASES + 1) * TAPS);
	for (let phase = 0; phase <= PHASES; phase++) {
		const row = filter.subarray(phase * TAPS, (phase + 1) * TAPS);
		let sum = 0;
		for (let tap = 0; tap < TAPS; tap++) {
			row[tap] = windowedSinc(tap - (TAPS / 2 - 1) - phase / PHASES, cutoff);
			sum += row[tap];
		}
		for (let tap = 0; tap < TAPS; tap++) row[tap] /= sum;
	}
	return filter;
}

/**
 * Converts straight from the input rate to the output rate with one sharp filter. Made for
 * sources that run close to the output rate, such as Yamaha FM chips at about 50 kHz. Sources
 * that run much faster need the decimator in external/chip_output_resampler instead.
 *
 * For every output sample: write `source` and call push() as often as advance() says, then
 * call resample() and read `output`.
 */
export class PolyphaseResampler {
	/** @param {number} [signalCount] signals that are resampled side by side */
	constructor(signalCount = 1) {
		this.signalCount = signalCount;
		this.source = new Float64Array(signalCount);
		this.output = new Float64Array(signalCount);
		/** Each signal's last TAPS samples, stored twice so that they can be read in one run */
		this.history = new Float64Array(signalCount * TAPS * 2);
		this.weights = new Float64Array(TAPS);
		this.filter = new Float64Array();
		this.cutoff = 0;
		this.step = 1;
		this.writeIndex = 0;
		this.position = 0;
	}

	/**
	 * @param {number} inputRate
	 * @param {number} outputRate
	 */
	configure(inputRate, outputRate) {
		this.step = inputRate / outputRate;
		const cutoff = Math.min(inputRate, outputRate) / 2 / inputRate;
		if (cutoff === this.cutoff) return;
		this.cutoff = cutoff;
		this.filter = designFilter(cutoff);
	}

	reset() {
		this.history.fill(0);
		this.output.fill(0);
		this.writeIndex = 0;
		this.position = 0;
	}

	/** @returns {number} how many input samples the next output sample needs */
	advance() {
		this.position += this.step;
		const needed = Math.floor(this.position);
		this.position -= needed;
		return needed;
	}

	push() {
		const { history, source, writeIndex } = this;
		for (let signal = 0; signal < this.signalCount; signal++) {
			const index = signal * TAPS * 2 + writeIndex;
			history[index] = history[index + TAPS] = source[signal];
		}
		this.writeIndex = (writeIndex + 1) % TAPS;
	}

	resample() {
		const { filter, history, output, weights, writeIndex } = this;
		const phase = this.position * PHASES;
		const row = Math.floor(phase) * TAPS;
		const blend = phase - Math.floor(phase);
		for (let tap = 0; tap < TAPS; tap++) {
			const weight = filter[row + tap];
			weights[tap] = weight + blend * (filter[row + TAPS + tap] - weight);
		}
		for (let signal = 0; signal < this.signalCount; signal++) {
			const start = signal * TAPS * 2 + writeIndex;
			let sum = 0;
			for (let tap = 0; tap < TAPS; tap++) sum += history[start + tap] * weights[tap];
			output[signal] = sum;
		}
	}
}
