import { resolveAyTimerMacros } from './ay-worklet-macros.js';
import { DEFAULT_AY_FM_WAVEFORM, DEFAULT_AY_TIMER_WAVEFORM } from './ay-timer-waveform.js';
import { resolveSidSyncbuzzerExclusive } from './ay-timer-row.js';

export { DEFAULT_AY_FM_WAVEFORM, DEFAULT_AY_TIMER_WAVEFORM, resolveSidSyncbuzzerExclusive };

/**
 * @typedef {'semitone' | 'period'} AyFmOffsetMode
 * @typedef {'triangle' | 'sine' | 'sawUp' | 'sawDown' | 'square'} AyTimerPwmSweepShape
 * @typedef {{
 *   sid: boolean,
 *   syncbuzzer?: boolean,
 *   fm?: boolean,
 *   envFm?: boolean,
 *   fmOffsetMode?: AyFmOffsetMode,
 *   envFmOffsetMode?: AyFmOffsetMode,
 *   detune?: number,
 *   semitone?: number,
 *   timerWaveform?: number[],
 *   timerWaveformLoop?: number,
 *   fmWaveform?: number[],
 *   fmWaveformLoop?: number,
 *   envFmWaveform?: number[],
 *   envFmWaveformLoop?: number
 * }} AyTimerRow
 * @typedef {{ timerPwmDuty?: number, timerPwmSweep?: number, timerPwmSweepMin?: number }} AyTimerPwmFields
 * @typedef {{ timerPwmSweepStartPhase?: number, timerPwmReverseSweep?: boolean }} AyTimerPwmStartSource
 * @typedef {{
 *   timerMacros: Record<string, { values: (boolean | number | string)[], loop: number, release?: number }>,
 *   timerPwmDuty: number,
 *   timerPwmSweepMin: number,
 *   timerPwmSweep: number,
 *   timerPwmPreserveOnNewNote: boolean,
 *   timerPwmSweepStartPhase: number,
 *   timerPwmSweepShape: AyTimerPwmSweepShape
 * }} AyNormalizedInstrumentFields
 */

export const DEFAULT_AY_SID_PERIOD_DETUNE = 1;
export const DEFAULT_AY_SID_PERIOD_SEMITONE_DETUNE = 0;
export const DEFAULT_AY_SYNCBUZZER_WAVEFORM = [8];
export const DEFAULT_AY_FM_PERIOD_WAVEFORM = [0, 16, 0, -16];
export const AY_FM_SEMITONE_MIN = -127;
export const AY_FM_SEMITONE_MAX = 128;
export const AY_FM_PERIOD_OFFSET_MIN = -4095;
export const AY_FM_PERIOD_OFFSET_MAX = 4095;
export const AY_TIMER_PWM_DUTY_MIN = 0;
export const AY_TIMER_PWM_DUTY_MAX = 100;
export const DEFAULT_AY_TIMER_PWM_DUTY = 50;
export const DEFAULT_AY_TIMER_PWM_SWEEP_MIN = 0;
export const DEFAULT_AY_TIMER_PWM_SWEEP = 0;
export const TIMER_PWM_SWEEP_UNINITIALIZED = -1;
export const AY_TIMER_PWM_SWEEP_START_PHASE_MAX = 1000;
export const DEFAULT_AY_TIMER_PWM_SWEEP_START_PHASE = 0;
export const AY_TIMER_PWM_SWEEP_START_PHASE_PEAK = AY_TIMER_PWM_SWEEP_START_PHASE_MAX / 2;
/** @type {readonly AyTimerPwmSweepShape[]} */
export const AY_TIMER_PWM_SWEEP_SHAPES = ['triangle', 'sine', 'sawUp', 'sawDown', 'square'];
/** @type {AyTimerPwmSweepShape} */
export const DEFAULT_AY_TIMER_PWM_SWEEP_SHAPE = 'triangle';
export const AY_TONE_REGISTER_PRESCALER = 16;
export const AY_AUTO_TIMER_TONE_MULTIPLIER = 16;
export const AY_TIMER_WAVEFORM_MAX_LENGTH = 32;

/** @param {AyTimerRow | undefined} row */
export function effectiveRowToneDetune(row) {
	return row?.semitone ?? DEFAULT_AY_SID_PERIOD_SEMITONE_DETUNE;
}

/** @param {AyTimerRow | undefined} row */
export function effectiveRowDetune(row) {
	return row?.detune ?? DEFAULT_AY_SID_PERIOD_DETUNE;
}

/**
 * @param {number} tonePeriod
 * @param {AyTimerRow | undefined} timerRow
 */
export function computeTimerEffectPeriod(tonePeriod, timerRow) {
	if (tonePeriod > 0) {
		const detune = effectiveRowDetune(timerRow) | 0;
		const semitone = effectiveRowToneDetune(timerRow) | 0;
		const transposeFactor = Math.pow(2, -semitone / 12);
		return Math.max(1, (Math.round(tonePeriod * transposeFactor) + detune) & 0xffff || 1);
	}
	return 1;
}

/**
 * @param {number} tonePeriod
 * @param {AyTimerRow | undefined} timerRow
 */
export function computeSidPeriod(tonePeriod, timerRow) {
	return computeTimerEffectPeriod(tonePeriod, timerRow);
}

/**
 * @param {number} basePeriod
 * @param {number} waveformStep
 * @param {AyFmOffsetMode} [mode]
 */
export function computeFmTonePeriod(basePeriod, waveformStep, mode = 'semitone') {
	const base = Math.max(1, basePeriod);
	if (mode === 'period') {
		const period = (base + clampFmPeriodOffset(waveformStep)) & 0xfff;
		return period === 0 ? 1 : period;
	}
	const factor = Math.pow(2, -clampFmSemitone(waveformStep) / 12);
	const period = Math.round(base * factor) & 0xfff;
	return period === 0 ? 1 : period;
}

/**
 * @param {number} basePeriod
 * @param {number} waveformStep
 * @param {AyFmOffsetMode} [mode]
 */
export function computeEnvFmEnvelopePeriod(basePeriod, waveformStep, mode = 'semitone') {
	const base = Math.max(1, basePeriod);
	if (mode === 'period') {
		const period = (base + clampFmPeriodOffset(waveformStep)) & 0xffff;
		return period === 0 ? 1 : period;
	}
	const factor = Math.pow(2, -clampFmSemitone(waveformStep) / 12);
	const period = Math.round(base * factor) & 0xffff;
	return period === 0 ? 1 : period;
}

/** @param {number} duty */
export function clampTimerPwmDuty(duty) {
	return Math.max(AY_TIMER_PWM_DUTY_MIN, Math.min(AY_TIMER_PWM_DUTY_MAX, duty | 0));
}

/** @param {number} sweep */
export function clampTimerPwmSweep(sweep) {
	return Math.max(0, Math.min(AY_TIMER_PWM_DUTY_MAX, sweep | 0));
}

/** @param {number} phase */
export function clampTimerPwmSweepStartPhase(phase) {
	return Math.max(0, Math.min(AY_TIMER_PWM_SWEEP_START_PHASE_MAX, Math.round(phase) | 0));
}

/** @param {AyTimerPwmStartSource} source */
export function resolveTimerPwmSweepStartPhase(source) {
	if (source.timerPwmSweepStartPhase !== undefined) {
		return clampTimerPwmSweepStartPhase(source.timerPwmSweepStartPhase);
	}
	if (source.timerPwmReverseSweep === true) {
		return AY_TIMER_PWM_SWEEP_START_PHASE_PEAK;
	}
	return DEFAULT_AY_TIMER_PWM_SWEEP_START_PHASE;
}

/**
 * @param {unknown} shape
 * @returns {AyTimerPwmSweepShape}
 */
export function resolveTimerPwmSweepShape(shape) {
	if (
		typeof shape === 'string' &&
		/** @type {readonly string[]} */ (AY_TIMER_PWM_SWEEP_SHAPES).includes(shape)
	) {
		return /** @type {AyTimerPwmSweepShape} */ (shape);
	}
	return DEFAULT_AY_TIMER_PWM_SWEEP_SHAPE;
}

/**
 * @param {number} phase
 * @param {AyTimerPwmSweepShape} shape
 * @param {number} minDuty
 * @param {number} maxDuty
 */
export function pwmSweepDutyAtPhase(phase, shape, minDuty, maxDuty) {
	const min = clampTimerPwmSweepMin(minDuty, maxDuty);
	const max = clampTimerPwmDuty(maxDuty);
	if (min >= max) {
		return max;
	}
	const p = clampTimerPwmSweepStartPhase(phase);
	const span = max - min;
	const t = p / AY_TIMER_PWM_SWEEP_START_PHASE_MAX;
	const half = AY_TIMER_PWM_SWEEP_START_PHASE_MAX / 2;

	switch (shape) {
		case 'sine':
			return Math.round(
				min +
					(span *
						(1 - Math.cos((2 * Math.PI * p) / AY_TIMER_PWM_SWEEP_START_PHASE_MAX))) /
						2
			);
		case 'sawUp':
			return Math.round(min + span * t);
		case 'sawDown':
			return Math.round(max - span * t);
		case 'square':
			return p < half ? max : min;
		case 'triangle':
		default:
			if (p <= half) {
				return Math.round(min + span * (p / half));
			}
			return Math.round(max - span * ((p - half) / half));
	}
}

/**
 * @param {number} startPhase
 * @param {number} minDuty
 * @param {number} maxDuty
 * @param {AyTimerPwmSweepShape} [shape]
 */
export function resolveTimerPwmSweepStart(
	startPhase,
	minDuty,
	maxDuty,
	shape = DEFAULT_AY_TIMER_PWM_SWEEP_SHAPE
) {
	const phase = clampTimerPwmSweepStartPhase(startPhase);
	return {
		phase,
		duty: pwmSweepDutyAtPhase(phase, shape, minDuty, maxDuty)
	};
}

/**
 * @param {number} basePeriod
 * @param {number} dutyPercent
 */
export function computeTimerPwmPeriods(basePeriod, dutyPercent) {
	const duty = clampTimerPwmDuty(dutyPercent) / 100;
	const cyclePeriod = Math.max(2, basePeriod * 2);
	const highPeriod = Math.max(1, Math.round(cyclePeriod * duty));
	const lowPeriod = Math.max(1, Math.round(cyclePeriod * (1 - duty)));
	return { highPeriod, lowPeriod };
}

/**
 * @param {number} basePeriod
 * @param {number} dutyPercent
 */
export function computeTimerPwmLowPeriod(basePeriod, dutyPercent) {
	return computeTimerPwmPeriods(basePeriod, dutyPercent).lowPeriod;
}

/** @param {AyTimerRow | undefined} row */
export function effectiveRowTimerWaveform(row) {
	return effectiveRowMixTimerWaveform(row);
}

/** @param {AyTimerRow | undefined} row */
export function effectiveRowMixTimerWaveform(row) {
	const waveform = row?.timerWaveform;
	if (waveform && waveform.length > 0) {
		return waveform.map((value) => value & 0xf).slice(0, AY_TIMER_WAVEFORM_MAX_LENGTH);
	}
	if (row?.syncbuzzer) {
		return [...DEFAULT_AY_SYNCBUZZER_WAVEFORM];
	}
	return [...DEFAULT_AY_TIMER_WAVEFORM];
}

/** @param {AyTimerRow | undefined} row */
export function effectiveRowTimerWaveformLoop(row) {
	return row?.timerWaveformLoop ?? 0;
}

/** @param {AyTimerRow | undefined} row */
export function effectiveRowFmWaveformLoop(row) {
	if (row?.fmWaveformLoop !== undefined) {
		return row.fmWaveformLoop;
	}
	return row?.timerWaveformLoop ?? 0;
}

/**
 * @param {AyTimerRow | undefined} row
 * @returns {AyFmOffsetMode}
 */
export function resolveAyFmOffsetMode(row) {
	return row?.fmOffsetMode === 'period' ? 'period' : 'semitone';
}

/**
 * @param {AyTimerRow | undefined} row
 * @returns {AyFmOffsetMode}
 */
export function resolveAyEnvFmOffsetMode(row) {
	if (row?.envFmOffsetMode === 'period' || row?.envFmOffsetMode === 'semitone') {
		return row.envFmOffsetMode;
	}
	return resolveAyFmOffsetMode(row);
}

/** @param {AyFmOffsetMode} mode */
export function defaultAyFmWaveform(mode) {
	return mode === 'period' ? [...DEFAULT_AY_FM_PERIOD_WAVEFORM] : [...DEFAULT_AY_FM_WAVEFORM];
}

/** @param {number} value */
export function clampFmSemitone(value) {
	return Math.max(AY_FM_SEMITONE_MIN, Math.min(AY_FM_SEMITONE_MAX, value | 0));
}

/** @param {number} value */
export function clampFmPeriodOffset(value) {
	return Math.max(AY_FM_PERIOD_OFFSET_MIN, Math.min(AY_FM_PERIOD_OFFSET_MAX, value | 0));
}

/**
 * @param {number} value
 * @param {AyFmOffsetMode} mode
 */
export function clampFmWaveformValue(value, mode) {
	return mode === 'period' ? clampFmPeriodOffset(value) : clampFmSemitone(value);
}

/**
 * @param {readonly number[]} waveform
 * @param {AyFmOffsetMode} [mode]
 */
export function normalizeFmWaveform(waveform, mode = 'semitone') {
	return waveform
		.map((value) => clampFmWaveformValue(value, mode))
		.slice(0, AY_TIMER_WAVEFORM_MAX_LENGTH);
}

/** @param {AyTimerRow | undefined} row */
export function rowUsesFmWaveform(row) {
	return !!row?.fm;
}

/** @param {AyTimerRow | undefined} row */
export function rowUsesEnvFmWaveform(row) {
	return !!row?.envFm;
}

/** @param {AyTimerRow | undefined} row */
export function rowUsesOffsetWaveform(row) {
	return rowUsesFmWaveform(row) || rowUsesEnvFmWaveform(row);
}

/** @param {AyTimerRow | undefined} row */
export function effectiveRowFmWaveform(row) {
	if (!rowUsesFmWaveform(row)) {
		return [...DEFAULT_AY_FM_WAVEFORM];
	}
	const mode = resolveAyFmOffsetMode(row);
	const waveform = row?.fmWaveform?.length
		? row.fmWaveform
		: !row?.sid && !row?.syncbuzzer && row?.timerWaveform?.length
			? row.timerWaveform
			: undefined;
	if (waveform && waveform.length > 0) {
		return normalizeFmWaveform(waveform, mode);
	}
	return defaultAyFmWaveform(mode);
}

/** @param {AyTimerRow | undefined} row */
export function effectiveRowEnvFmWaveform(row) {
	if (!rowUsesEnvFmWaveform(row)) {
		return [...DEFAULT_AY_FM_WAVEFORM];
	}
	const mode = resolveAyEnvFmOffsetMode(row);
	const waveform = row?.envFmWaveform?.length
		? row.envFmWaveform
		: !row?.sid && !row?.syncbuzzer && row?.timerWaveform?.length
			? row.timerWaveform
			: undefined;
	if (waveform && waveform.length > 0) {
		return normalizeFmWaveform(waveform, mode);
	}
	return defaultAyFmWaveform(mode);
}

/** @param {AyTimerRow | undefined} row */
export function effectiveRowEnvFmWaveformLoop(row) {
	if (row?.envFmWaveformLoop !== undefined) {
		return row.envFmWaveformLoop;
	}
	return row?.timerWaveformLoop ?? 0;
}

/** @param {readonly number[]} waveform */
export function isDefaultFmTimerWaveform(waveform) {
	return (
		waveform.length === DEFAULT_AY_FM_WAVEFORM.length &&
		waveform.every(
			(value, index) =>
				clampFmSemitone(value) === clampFmSemitone(DEFAULT_AY_FM_WAVEFORM[index])
		)
	);
}

/** @param {readonly number[]} waveform */
export function isDefaultSidTimerWaveform(waveform) {
	return (
		waveform.length === DEFAULT_AY_TIMER_WAVEFORM.length &&
		waveform.every((value, index) => (value & 0xf) === (DEFAULT_AY_TIMER_WAVEFORM[index] & 0xf))
	);
}

/** @param {readonly number[]} waveform */
export function isClassicSidTimerWaveform(waveform) {
	return waveform.length === 2 && (waveform[0] & 0xf) === 15 && (waveform[1] & 0xf) === 0;
}

/** @param {number | null | undefined} envelopeShape */
export function isPatternEnvelopeShapeSet(envelopeShape) {
	return envelopeShape != null && envelopeShape > 0 && envelopeShape < 15;
}

/**
 * @param {AyTimerRow | undefined} timerRow
 * @param {number} patternEnvelopeShape
 * @param {number} [mixerEnvelopeShape]
 */
export function resolveSyncbuzzerWaveform(timerRow, patternEnvelopeShape, mixerEnvelopeShape = 0) {
	const steps = effectiveRowTimerWaveform(timerRow).map((value) => value & 0xf);
	const fallbackShape = isPatternEnvelopeShapeSet(mixerEnvelopeShape)
		? mixerEnvelopeShape & 0xf
		: isPatternEnvelopeShapeSet(patternEnvelopeShape)
			? patternEnvelopeShape & 0xf
			: 0;
	if (fallbackShape === 0) {
		return steps;
	}
	return steps.map((step) => (step === 0 ? fallbackShape : step));
}

/** @param {AyTimerRow | undefined} row */
export function rowSupportsSidTimerPwm(row) {
	return !!row?.sid && effectiveRowMixTimerWaveform(row).length === 2;
}

/** @param {AyTimerRow | undefined} row */
export function rowSupportsSyncbuzzerTimerPwm(row) {
	return !!row?.syncbuzzer && effectiveRowMixTimerWaveform(row).length === 2;
}

/** @param {AyTimerRow | undefined} row */
export function rowSupportsFmTimerPwm(row) {
	return !!row?.fm && effectiveRowFmWaveform(row).length === 2;
}

/** @param {AyTimerRow | undefined} row */
export function rowSupportsEnvFmTimerPwm(row) {
	return !!row?.envFm && effectiveRowEnvFmWaveform(row).length === 2;
}

/** @param {AyTimerRow | undefined} row */
export function rowSupportsTimerPwm(row) {
	return (
		rowSupportsSidTimerPwm(row) ||
		rowSupportsSyncbuzzerTimerPwm(row) ||
		rowSupportsFmTimerPwm(row) ||
		rowSupportsEnvFmTimerPwm(row)
	);
}

/** @param {AyTimerRow | undefined} row */
export function rowUsesSyncbuzzerPwmDuty(row) {
	return rowSupportsSyncbuzzerTimerPwm(row);
}

/**
 * @param {AyTimerPwmFields} fields
 * @param {AyTimerRow | undefined} row
 */
export function effectiveRowTimerPwmDuty(fields, row) {
	if (!rowSupportsTimerPwm(row)) {
		return DEFAULT_AY_TIMER_PWM_DUTY;
	}
	return clampTimerPwmDuty(fields.timerPwmDuty ?? DEFAULT_AY_TIMER_PWM_DUTY);
}

/**
 * @param {AyTimerPwmFields} fields
 * @param {AyTimerRow | undefined} row
 */
export function effectiveRowTimerPwmSweep(fields, row) {
	if (!rowSupportsTimerPwm(row)) {
		return DEFAULT_AY_TIMER_PWM_SWEEP;
	}
	return clampTimerPwmSweep(fields.timerPwmSweep ?? DEFAULT_AY_TIMER_PWM_SWEEP);
}

/**
 * @param {AyTimerPwmFields} fields
 * @param {AyTimerRow | undefined} row
 */
export function effectiveRowTimerPwmSweepMin(fields, row) {
	if (!rowSupportsTimerPwm(row)) {
		return DEFAULT_AY_TIMER_PWM_SWEEP_MIN;
	}
	return clampTimerPwmSweepMin(
		fields.timerPwmSweepMin ?? DEFAULT_AY_TIMER_PWM_SWEEP_MIN,
		fields.timerPwmDuty ?? DEFAULT_AY_TIMER_PWM_DUTY
	);
}

/**
 * @param {number} min
 * @param {number} maxDuty
 */
export function clampTimerPwmSweepMin(min, maxDuty) {
	const clampedMax = clampTimerPwmDuty(maxDuty);
	return Math.max(AY_TIMER_PWM_DUTY_MIN, Math.min(clampedMax, min | 0));
}

/**
 * @param {number} currentPhase
 * @param {number} sweepSpeed
 * @param {number} minDuty
 * @param {number} maxDuty
 * @param {number} [startPhase]
 * @param {AyTimerPwmSweepShape} [shape]
 */
export function advanceTimerPwmSweep(
	currentPhase,
	sweepSpeed,
	minDuty,
	maxDuty,
	startPhase = DEFAULT_AY_TIMER_PWM_SWEEP_START_PHASE,
	shape = DEFAULT_AY_TIMER_PWM_SWEEP_SHAPE
) {
	const min = clampTimerPwmSweepMin(minDuty, maxDuty);
	const max = clampTimerPwmDuty(maxDuty);

	if (sweepSpeed <= 0 || min >= max) {
		return { phase: 0, duty: max };
	}

	if (currentPhase < 0) {
		const phase = clampTimerPwmSweepStartPhase(startPhase);
		return {
			phase,
			duty: pwmSweepDutyAtPhase(phase, shape, minDuty, maxDuty)
		};
	}

	const modulus = AY_TIMER_PWM_SWEEP_START_PHASE_MAX + 1;
	const nextPhase = (currentPhase + sweepSpeed) % modulus;

	return {
		phase: nextPhase,
		duty: pwmSweepDutyAtPhase(nextPhase, shape, minDuty, maxDuty)
	};
}

function createDefaultInstrumentTimerPwmFields() {
	return {
		timerPwmDuty: DEFAULT_AY_TIMER_PWM_DUTY,
		timerPwmSweepMin: DEFAULT_AY_TIMER_PWM_SWEEP_MIN,
		timerPwmSweep: DEFAULT_AY_TIMER_PWM_SWEEP
	};
}

/** @param {AyTimerPwmFields} source */
function normalizeInstrumentTimerPwmFields(source) {
	const timerPwmDuty = clampTimerPwmDuty(source.timerPwmDuty ?? DEFAULT_AY_TIMER_PWM_DUTY);
	const timerPwmSweep = clampTimerPwmSweep(source.timerPwmSweep ?? DEFAULT_AY_TIMER_PWM_SWEEP);
	return {
		timerPwmDuty,
		timerPwmSweepMin:
			timerPwmSweep <= 0
				? DEFAULT_AY_TIMER_PWM_SWEEP_MIN
				: clampTimerPwmSweepMin(
						source.timerPwmSweepMin ?? DEFAULT_AY_TIMER_PWM_SWEEP_MIN,
						timerPwmDuty
					),
		timerPwmSweep
	};
}

function createDefaultAyTimerRow() {
	return {
		sid: false,
		syncbuzzer: false,
		fm: false,
		envFm: false,
		timerWaveform: [...DEFAULT_AY_TIMER_WAVEFORM],
		timerWaveformLoop: 0,
		fmWaveform: [...DEFAULT_AY_FM_WAVEFORM],
		fmWaveformLoop: 0,
		envFmWaveform: [...DEFAULT_AY_FM_WAVEFORM],
		envFmWaveformLoop: 0
	};
}

/**
 * @param {AyTimerRow | undefined} row
 * @returns {AyTimerRow}
 */
export function normalizeTimerRow(row) {
	const defaults = createDefaultAyTimerRow();
	const fm = row?.fm ?? defaults.fm;
	const envFm = row?.envFm ?? defaults.envFm;
	const fmOffsetMode = resolveAyFmOffsetMode(row);
	const envFmOffsetMode = resolveAyEnvFmOffsetMode(row);
	const sid = row?.sid ?? defaults.sid;
	const syncbuzzer = row?.syncbuzzer ?? defaults.syncbuzzer;
	const legacySharedWaveform = row?.timerWaveform?.length ? [...row.timerWaveform] : undefined;
	const dedicatedFmWaveform = row?.fmWaveform?.length ? row.fmWaveform : undefined;
	const dedicatedEnvFmWaveform = row?.envFmWaveform?.length ? row.envFmWaveform : undefined;
	const legacyForOffsetEffects =
		legacySharedWaveform && !sid && !syncbuzzer ? legacySharedWaveform : undefined;
	const fmWaveform = dedicatedFmWaveform
		? normalizeFmWaveform(dedicatedFmWaveform, fmOffsetMode)
		: fm && legacyForOffsetEffects
			? normalizeFmWaveform(legacyForOffsetEffects, fmOffsetMode)
			: defaultAyFmWaveform(fmOffsetMode);
	const envFmWaveform = dedicatedEnvFmWaveform
		? normalizeFmWaveform(dedicatedEnvFmWaveform, envFmOffsetMode)
		: envFm && legacyForOffsetEffects
			? normalizeFmWaveform(legacyForOffsetEffects, envFmOffsetMode)
			: defaultAyFmWaveform(envFmOffsetMode);
	const timerWaveform =
		legacySharedWaveform && (sid || syncbuzzer || (!fm && !envFm))
			? legacySharedWaveform
					.map((value) => value & 0xf)
					.slice(0, AY_TIMER_WAVEFORM_MAX_LENGTH)
			: sid || syncbuzzer
				? (legacySharedWaveform
						?.map((value) => value & 0xf)
						.slice(0, AY_TIMER_WAVEFORM_MAX_LENGTH) ??
					(syncbuzzer
						? [...DEFAULT_AY_SYNCBUZZER_WAVEFORM]
						: [...DEFAULT_AY_TIMER_WAVEFORM]))
				: [...DEFAULT_AY_TIMER_WAVEFORM];
	/** @type {AyTimerRow} */
	const normalized = {
		sid,
		syncbuzzer,
		fm,
		envFm,
		fmOffsetMode,
		envFmOffsetMode,
		timerWaveform,
		timerWaveformLoop: row?.timerWaveformLoop ?? defaults.timerWaveformLoop,
		fmWaveform,
		fmWaveformLoop: row?.fmWaveformLoop ?? row?.timerWaveformLoop ?? defaults.fmWaveformLoop,
		envFmWaveform,
		envFmWaveformLoop:
			row?.envFmWaveformLoop ??
			row?.fmWaveformLoop ??
			row?.timerWaveformLoop ??
			defaults.envFmWaveformLoop
	};
	if (row?.detune !== undefined) {
		normalized.detune = row.detune;
	}
	if (row?.semitone !== undefined) {
		normalized.semitone = row.semitone;
	}
	if (fmOffsetMode === 'period') {
		normalized.fmOffsetMode = 'period';
	}
	return resolveSidSyncbuzzerExclusive(normalized);
}

/**
 * @param {AyTimerRow} row
 * @returns {AyTimerRow}
 */
function applyExclusiveTimerEffects(row) {
	return resolveSidSyncbuzzerExclusive(row);
}

/**
 * @param {AyTimerPwmFields} instrument
 * @param {readonly AyTimerPwmFields[]} sourceRows
 */
function resolveInstrumentTimerPwmFields(instrument, sourceRows) {
	if (
		instrument.timerPwmDuty !== undefined ||
		instrument.timerPwmSweepMin !== undefined ||
		instrument.timerPwmSweep !== undefined
	) {
		return normalizeInstrumentTimerPwmFields(instrument);
	}

	const legacyRow = sourceRows.find(
		(row) =>
			row?.timerPwmDuty !== undefined ||
			row?.timerPwmSweepMin !== undefined ||
			row?.timerPwmSweep !== undefined
	);
	if (legacyRow) {
		return normalizeInstrumentTimerPwmFields(legacyRow);
	}

	return createDefaultInstrumentTimerPwmFields();
}

/**
 * @param {object} instrument
 * @returns {AyNormalizedInstrumentFields}
 */
export function normalizeAyInstrumentFields(instrument) {
	const source =
		/** @type {AyTimerPwmStartSource & AyTimerPwmFields & { timerPwmPreserveOnNewNote?: boolean, timerPwmSweepShape?: unknown }} */ (
			instrument
		);
	return {
		timerMacros: resolveAyTimerMacros(source),
		...resolveInstrumentTimerPwmFields(source, []),
		timerPwmPreserveOnNewNote: source.timerPwmPreserveOnNewNote === true,
		timerPwmSweepStartPhase: resolveTimerPwmSweepStartPhase(source),
		timerPwmSweepShape: resolveTimerPwmSweepShape(source.timerPwmSweepShape)
	};
}

/** @param {number} finalVolume */
export function getAySidBaseVolume(finalVolume) {
	return finalVolume & 0x0f;
}
