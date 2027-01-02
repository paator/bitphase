export const FM_WAVE_SAMPLES = 460;

const LEVEL_STEP_DB = 0.75;
const SUSTAIN_STEP_DB = 3;
const MODULATION_CYCLES = 4;
const FEEDBACK_CYCLES = 2;
const FEEDBACK_MAX = 7;
const SHOWN_PERIODS = 2;

export type FmWaveOperator = {
	multiplier: number;
	gain: number;
	modulators: readonly number[];
	halfSine?: boolean;
};

export type FmWaveVoice = {
	operators: readonly FmWaveOperator[];
	carriers: readonly number[];
	feedback: number;
};

export function fmOperatorGain(level: number, sustain: number): number {
	return 10 ** (-(level * LEVEL_STEP_DB + sustain * SUSTAIN_STEP_DB) / 20);
}

function operatorWave(cycles: number, halfSine = false): number {
	const value = Math.sin(2 * Math.PI * cycles);
	return halfSine ? Math.max(0, value) : value;
}

export function fmWaveform(
	{ operators, carriers, feedback }: FmWaveVoice,
	sampleCount: number
): number[] {
	const feedbackDepth =
		feedback === 0 ? 0 : (FEEDBACK_CYCLES / 2) * 2 ** (feedback - FEEDBACK_MAX);
	const wave: number[] = [];
	let previous = 0;
	let beforePrevious = 0;
	const feedbackSettlingSamples = sampleCount;
	for (let index = -feedbackSettlingSamples; index < sampleCount; index++) {
		const cycles = ((index + sampleCount) / sampleCount) * SHOWN_PERIODS;
		const outputs: number[] = [];
		operators.forEach(({ multiplier, gain, modulators, halfSine }, operator) => {
			const modulation =
				operator === 0
					? (previous + beforePrevious) * feedbackDepth
					: modulators.reduce((sum, source) => sum + outputs[source]!, 0) *
						MODULATION_CYCLES;
			outputs.push(gain * operatorWave(cycles * multiplier + modulation, halfSine));
		});
		beforePrevious = previous;
		previous = outputs[0]!;
		if (index < 0) continue;
		const sum = carriers.reduce((total, carrier) => total + outputs[carrier]!, 0);
		wave.push(sum / Math.max(1, carriers.length));
	}
	return wave;
}

export function wavePath(wave: readonly number[], width: number, height: number): string {
	const middle = height / 2;
	return wave
		.map((value, index) => {
			const x = (index / (wave.length - 1)) * width;
			return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${(middle - value * middle).toFixed(1)}`;
		})
		.join('');
}
