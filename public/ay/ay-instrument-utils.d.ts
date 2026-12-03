export type AyFmOffsetMode = 'semitone' | 'period';

export type AyTimerPwmSweepShape = 'triangle' | 'sine' | 'sawUp' | 'sawDown' | 'square';

export type AyTimerRow = {
	sid: boolean;
	syncbuzzer?: boolean;
	fm?: boolean;
	envFm?: boolean;
	fmOffsetMode?: AyFmOffsetMode;
	envFmOffsetMode?: AyFmOffsetMode;
	detune?: number;
	semitone?: number;
	timerWaveform?: number[];
	timerWaveformLoop?: number;
	fmWaveform?: number[];
	fmWaveformLoop?: number;
	envFmWaveform?: number[];
	envFmWaveformLoop?: number;
};

export type AyNormalizedInstrumentFields = {
	timerMacros: Record<string, { values: (boolean | number | string)[]; loop: number; release?: number }>;
	timerPwmDuty: number;
	timerPwmSweepMin: number;
	timerPwmSweep: number;
	timerPwmPreserveOnNewNote: boolean;
	timerPwmSweepStartPhase: number;
	timerPwmSweepShape: AyTimerPwmSweepShape;
};

export const DEFAULT_AY_SID_PERIOD_DETUNE: number;
export const DEFAULT_AY_SID_PERIOD_SEMITONE_DETUNE: number;
export const DEFAULT_AY_TIMER_WAVEFORM: readonly number[];
export const DEFAULT_AY_SYNCBUZZER_WAVEFORM: readonly number[];
export const DEFAULT_AY_FM_WAVEFORM: readonly number[];
export const DEFAULT_AY_FM_PERIOD_WAVEFORM: readonly number[];
export const AY_FM_SEMITONE_MIN: number;
export const AY_FM_SEMITONE_MAX: number;
export const AY_FM_PERIOD_OFFSET_MIN: number;
export const AY_FM_PERIOD_OFFSET_MAX: number;
export const AY_TIMER_PWM_DUTY_MIN: number;
export const AY_TIMER_PWM_DUTY_MAX: number;
export const DEFAULT_AY_TIMER_PWM_DUTY: number;
export const DEFAULT_AY_TIMER_PWM_SWEEP_MIN: number;
export const DEFAULT_AY_TIMER_PWM_SWEEP: number;
export const TIMER_PWM_SWEEP_UNINITIALIZED: number;
export const AY_TIMER_PWM_SWEEP_START_PHASE_MAX: number;
export const DEFAULT_AY_TIMER_PWM_SWEEP_START_PHASE: number;
export const AY_TIMER_PWM_SWEEP_START_PHASE_PEAK: number;
export const AY_TIMER_PWM_SWEEP_SHAPES: readonly [
	'triangle',
	'sine',
	'sawUp',
	'sawDown',
	'square'
];
export const DEFAULT_AY_TIMER_PWM_SWEEP_SHAPE: AyTimerPwmSweepShape;
export const AY_TONE_REGISTER_PRESCALER: number;
export const AY_AUTO_TIMER_TONE_MULTIPLIER: number;
export const AY_TIMER_WAVEFORM_MAX_LENGTH: number;

export function effectiveRowToneDetune(row: AyTimerRow | undefined): number;
export function effectiveRowDetune(row: AyTimerRow | undefined): number;
export function computeTimerEffectPeriod(tonePeriod: number, timerRow?: AyTimerRow): number;
export function computeSidPeriod(tonePeriod: number, timerRow?: AyTimerRow): number;
export function computeFmTonePeriod(
	basePeriod: number,
	waveformStep: number,
	mode?: AyFmOffsetMode
): number;
export function computeEnvFmEnvelopePeriod(
	basePeriod: number,
	waveformStep: number,
	mode?: AyFmOffsetMode
): number;
export function clampTimerPwmDuty(duty: number): number;
export function clampTimerPwmSweep(sweep: number): number;
export function clampTimerPwmSweepStartPhase(phase: number): number;
export function resolveTimerPwmSweepStartPhase(source: {
	timerPwmSweepStartPhase?: number;
	timerPwmReverseSweep?: boolean;
}): number;
export function resolveTimerPwmSweepShape(shape: unknown): AyTimerPwmSweepShape;
export function pwmSweepDutyAtPhase(
	phase: number,
	shape: AyTimerPwmSweepShape,
	minDuty: number,
	maxDuty: number
): number;
export function resolveTimerPwmSweepStart(
	startPhase: number,
	minDuty: number,
	maxDuty: number,
	shape?: AyTimerPwmSweepShape
): { phase: number; duty: number };
export function computeTimerPwmPeriods(
	basePeriod: number,
	dutyPercent: number
): { highPeriod: number; lowPeriod: number };
export function computeTimerPwmLowPeriod(basePeriod: number, dutyPercent: number): number;
export function effectiveRowTimerWaveform(row: AyTimerRow | undefined): number[];
export function effectiveRowMixTimerWaveform(row: AyTimerRow | undefined): number[];
export function effectiveRowTimerWaveformLoop(row: AyTimerRow | undefined): number;
export function effectiveRowFmWaveformLoop(row: AyTimerRow | undefined): number;
export function resolveAyFmOffsetMode(row: AyTimerRow | undefined): AyFmOffsetMode;
export function resolveAyEnvFmOffsetMode(row: AyTimerRow | undefined): AyFmOffsetMode;
export function defaultAyFmWaveform(mode: AyFmOffsetMode): number[];
export function clampFmSemitone(value: number): number;
export function clampFmPeriodOffset(value: number): number;
export function clampFmWaveformValue(value: number, mode: AyFmOffsetMode): number;
export function normalizeFmWaveform(waveform: readonly number[], mode?: AyFmOffsetMode): number[];
export function rowUsesFmWaveform(row: AyTimerRow | undefined): boolean;
export function rowUsesEnvFmWaveform(row: AyTimerRow | undefined): boolean;
export function rowUsesOffsetWaveform(row: AyTimerRow | undefined): boolean;
export function effectiveRowFmWaveform(row: AyTimerRow | undefined): number[];
export function effectiveRowEnvFmWaveform(row: AyTimerRow | undefined): number[];
export function effectiveRowEnvFmWaveformLoop(row: AyTimerRow | undefined): number;
export function isDefaultFmTimerWaveform(waveform: readonly number[]): boolean;
export function isDefaultSidTimerWaveform(waveform: readonly number[]): boolean;
export function isClassicSidTimerWaveform(waveform: readonly number[]): boolean;
export function isPatternEnvelopeShapeSet(envelopeShape: number | null | undefined): boolean;
export function resolveSyncbuzzerWaveform(
	timerRow: AyTimerRow | undefined,
	patternEnvelopeShape: number,
	mixerEnvelopeShape?: number
): number[];
export function rowSupportsSidTimerPwm(row: AyTimerRow | undefined): boolean;
export function rowSupportsSyncbuzzerTimerPwm(row: AyTimerRow | undefined): boolean;
export function rowSupportsFmTimerPwm(row: AyTimerRow | undefined): boolean;
export function rowSupportsEnvFmTimerPwm(row: AyTimerRow | undefined): boolean;
export function rowSupportsTimerPwm(row: AyTimerRow | undefined): boolean;
export function rowUsesSyncbuzzerPwmDuty(row: AyTimerRow | undefined): boolean;
export function effectiveRowTimerPwmDuty(
	fields: { timerPwmDuty?: number },
	row: AyTimerRow | undefined
): number;
export function effectiveRowTimerPwmSweep(
	fields: { timerPwmSweep?: number },
	row: AyTimerRow | undefined
): number;
export function effectiveRowTimerPwmSweepMin(
	fields: { timerPwmSweepMin?: number; timerPwmDuty?: number },
	row: AyTimerRow | undefined
): number;
export function clampTimerPwmSweepMin(min: number, maxDuty: number): number;
export function advanceTimerPwmSweep(
	currentPhase: number,
	sweepSpeed: number,
	minDuty: number,
	maxDuty: number,
	startPhase?: number,
	shape?: AyTimerPwmSweepShape
): { phase: number; duty: number };
export function normalizeAyInstrumentFields(instrument: object): AyNormalizedInstrumentFields;
export function resolveSidSyncbuzzerExclusive(row: AyTimerRow): AyTimerRow;
export function normalizeTimerRow(row: AyTimerRow | undefined): AyTimerRow;
export function getAySidBaseVolume(finalVolume: number): number;
