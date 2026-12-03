import type { Instrument } from '../../models/song';
import {
	cloneInstrumentMacros,
	INSTRUMENT_MACRO_MIN_LENGTH,
	resolveTimerInstrumentMacros,
	sampleInstrumentRowFromMacros,
	type InstrumentMacros
} from '../base/instrument-macros';
import { AY_TIMER_MACRO_FIELDS } from './ay-timer-macros';
import { copyInstrumentSampleFields } from './sample-region';
import * as ayWorklet from './instrument-worklet';

export type { AyFmOffsetMode, AyTimerRow } from '../../../../public/ay/ay-instrument-utils.js';
import type { AyFmOffsetMode, AyTimerRow } from '../../../../public/ay/ay-instrument-utils.js';

export {
	AY_AUTO_TIMER_TONE_MULTIPLIER,
	AY_FM_PERIOD_OFFSET_MAX,
	AY_FM_PERIOD_OFFSET_MIN,
	AY_FM_SEMITONE_MAX,
	AY_FM_SEMITONE_MIN,
	AY_TIMER_PWM_DUTY_MAX,
	AY_TIMER_PWM_DUTY_MIN,
	AY_TIMER_PWM_SWEEP_SHAPES,
	AY_TIMER_PWM_SWEEP_START_PHASE_MAX,
	AY_TIMER_PWM_SWEEP_START_PHASE_PEAK,
	AY_TIMER_WAVEFORM_MAX_LENGTH,
	AY_TONE_REGISTER_PRESCALER,
	DEFAULT_AY_FM_PERIOD_WAVEFORM,
	DEFAULT_AY_FM_WAVEFORM,
	DEFAULT_AY_SID_PERIOD_DETUNE,
	DEFAULT_AY_SID_PERIOD_SEMITONE_DETUNE,
	DEFAULT_AY_SYNCBUZZER_WAVEFORM,
	DEFAULT_AY_TIMER_PWM_DUTY,
	DEFAULT_AY_TIMER_PWM_SWEEP,
	DEFAULT_AY_TIMER_PWM_SWEEP_MIN,
	DEFAULT_AY_TIMER_PWM_SWEEP_SHAPE,
	DEFAULT_AY_TIMER_PWM_SWEEP_START_PHASE,
	DEFAULT_AY_TIMER_WAVEFORM,
	TIMER_PWM_SWEEP_UNINITIALIZED,
	advanceTimerPwmSweep,
	clampFmPeriodOffset,
	clampFmSemitone,
	clampFmWaveformValue,
	clampTimerPwmDuty,
	clampTimerPwmSweep,
	clampTimerPwmSweepMin,
	clampTimerPwmSweepStartPhase,
	computeEnvFmEnvelopePeriod,
	computeFmTonePeriod,
	computeSidPeriod,
	computeTimerEffectPeriod,
	computeTimerPwmLowPeriod,
	computeTimerPwmPeriods,
	defaultAyFmWaveform,
	effectiveRowDetune,
	effectiveRowEnvFmWaveform,
	effectiveRowEnvFmWaveformLoop,
	effectiveRowFmWaveform,
	effectiveRowFmWaveformLoop,
	effectiveRowMixTimerWaveform,
	effectiveRowTimerPwmDuty,
	effectiveRowTimerPwmSweep,
	effectiveRowTimerPwmSweepMin,
	effectiveRowTimerWaveform,
	effectiveRowTimerWaveformLoop,
	effectiveRowToneDetune,
	isClassicSidTimerWaveform,
	isDefaultFmTimerWaveform,
	isDefaultSidTimerWaveform,
	isPatternEnvelopeShapeSet,
	normalizeAyInstrumentFields,
	normalizeFmWaveform,
	pwmSweepDutyAtPhase,
	resolveAyEnvFmOffsetMode,
	resolveAyFmOffsetMode,
	resolveSidSyncbuzzerExclusive,
	resolveSyncbuzzerWaveform,
	resolveTimerPwmSweepShape,
	resolveTimerPwmSweepStart,
	resolveTimerPwmSweepStartPhase,
	rowSupportsEnvFmTimerPwm,
	rowSupportsFmTimerPwm,
	rowSupportsSidTimerPwm,
	rowSupportsSyncbuzzerTimerPwm,
	rowSupportsTimerPwm,
	rowUsesEnvFmWaveform,
	rowUsesFmWaveform,
	rowUsesOffsetWaveform,
	rowUsesSyncbuzzerPwmDuty
} from './instrument-worklet';

export type AyInstrumentFields = {
	timerMacros: InstrumentMacros;
	timerPwmDuty: number;
	timerPwmSweepMin: number;
	timerPwmSweep: number;
	timerPwmPreserveOnNewNote: boolean;
	timerPwmSweepStartPhase: number;
	timerPwmSweepShape: AyTimerPwmSweepShape;
	sampleData?: number[];
	sampleRate?: number;
	sampleStart?: number;
	sampleEnd?: number;
	sampleLoopStart?: number;
	sampleLength?: number;
	sampleLoopEnabled?: boolean;
	sampleLoop?: number;
};

export type AyTimerPwmSweepShape = (typeof ayWorklet.AY_TIMER_PWM_SWEEP_SHAPES)[number];

export const AY_TIMER_PWM_PERCENT_MAX_DIGITS = 3;
export const AY_TIMER_PWM_SWEEP_SHAPE_LABELS: Record<AyTimerPwmSweepShape, string> = {
	triangle: 'Triangle',
	sine: 'Sine',
	sawUp: 'Saw up',
	sawDown: 'Saw down',
	square: 'Square'
};
export const AY_TIMER_WAVEFORM_MIN_LENGTH = 1;

type ExtendedInstrument = Instrument & {
	timerMacros?: InstrumentMacros;
	timerPwmDuty?: number;
	timerPwmSweepMin?: number;
	timerPwmSweep?: number;
	timerPwmPreserveOnNewNote?: boolean;
	timerPwmReverseSweep?: boolean;
	timerPwmSweepStartPhase?: number;
	timerPwmSweepShape?: AyTimerPwmSweepShape;
	sampleData?: number[];
	sampleRate?: number;
	sampleStart?: number;
	sampleEnd?: number;
	sampleLoopStart?: number;
	sampleLength?: number;
	sampleLoopEnabled?: boolean;
	sampleLoop?: number;
};

type LegacyTimerRow = AyTimerRow & {
	timerPwmDuty?: number;
	timerPwmSweepMin?: number;
	timerPwmSweep?: number;
};

export function createDefaultInstrumentTimerPwmFields(): Pick<
	AyInstrumentFields,
	'timerPwmDuty' | 'timerPwmSweepMin' | 'timerPwmSweep'
> {
	return {
		timerPwmDuty: ayWorklet.DEFAULT_AY_TIMER_PWM_DUTY,
		timerPwmSweepMin: ayWorklet.DEFAULT_AY_TIMER_PWM_SWEEP_MIN,
		timerPwmSweep: ayWorklet.DEFAULT_AY_TIMER_PWM_SWEEP
	};
}

export function createDefaultAyTimerRow(): AyTimerRow {
	return {
		sid: false,
		syncbuzzer: false,
		fm: false,
		envFm: false,
		timerWaveform: [...ayWorklet.DEFAULT_AY_TIMER_WAVEFORM],
		timerWaveformLoop: 0,
		fmWaveform: [...ayWorklet.DEFAULT_AY_FM_WAVEFORM],
		fmWaveformLoop: 0,
		envFmWaveform: [...ayWorklet.DEFAULT_AY_FM_WAVEFORM],
		envFmWaveformLoop: 0
	};
}

export function fmSemitoneToNormalized(value: number): number {
	const semitone = ayWorklet.clampFmSemitone(value);
	return (
		(semitone - ayWorklet.AY_FM_SEMITONE_MIN) /
		(ayWorklet.AY_FM_SEMITONE_MAX - ayWorklet.AY_FM_SEMITONE_MIN)
	);
}

export function normalizedToFmSemitone(normalized: number): number {
	const clamped = Math.max(0, Math.min(1, normalized));
	return ayWorklet.clampFmSemitone(
		Math.round(
			clamped * (ayWorklet.AY_FM_SEMITONE_MAX - ayWorklet.AY_FM_SEMITONE_MIN) +
				ayWorklet.AY_FM_SEMITONE_MIN
		)
	);
}

export function fmPeriodOffsetToNormalized(value: number): number {
	const offset = ayWorklet.clampFmPeriodOffset(value);
	return (
		(offset - ayWorklet.AY_FM_PERIOD_OFFSET_MIN) /
		(ayWorklet.AY_FM_PERIOD_OFFSET_MAX - ayWorklet.AY_FM_PERIOD_OFFSET_MIN)
	);
}

export function normalizedToFmPeriodOffset(normalized: number): number {
	const clamped = Math.max(0, Math.min(1, normalized));
	return ayWorklet.clampFmPeriodOffset(
		Math.round(
			clamped * (ayWorklet.AY_FM_PERIOD_OFFSET_MAX - ayWorklet.AY_FM_PERIOD_OFFSET_MIN) +
				ayWorklet.AY_FM_PERIOD_OFFSET_MIN
		)
	);
}

function resolvePanelOffsetWaveformSource(
	row: AyTimerRow | undefined,
	field: 'fmWaveform' | 'envFmWaveform'
): number[] | undefined {
	const dedicated = row?.[field];
	if (dedicated?.length) {
		return dedicated;
	}
	if (!row?.sid && !row?.syncbuzzer && row?.timerWaveform?.length) {
		return row.timerWaveform;
	}
	return undefined;
}

export function panelRowFmWaveform(row: AyTimerRow | undefined): number[] {
	const mode = ayWorklet.resolveAyFmOffsetMode(row);
	const waveform = resolvePanelOffsetWaveformSource(row, 'fmWaveform');
	if (waveform?.length) {
		return ayWorklet.normalizeFmWaveform(waveform, mode);
	}
	return ayWorklet.defaultAyFmWaveform(mode);
}

export function panelRowEnvFmWaveform(row: AyTimerRow | undefined): number[] {
	const mode = ayWorklet.resolveAyEnvFmOffsetMode(row);
	const waveform = resolvePanelOffsetWaveformSource(row, 'envFmWaveform');
	if (waveform?.length) {
		return ayWorklet.normalizeFmWaveform(waveform, mode);
	}
	return ayWorklet.defaultAyFmWaveform(mode);
}

export function instrumentSupportsTimerPwm(fields: AyInstrumentFields): boolean {
	const maxTick = Math.max(
		INSTRUMENT_MACRO_MIN_LENGTH,
		...AY_TIMER_MACRO_FIELDS.map((field) => fields.timerMacros[field.id]?.values.length ?? 0)
	);
	for (let tick = 0; tick < maxTick; tick++) {
		const row = sampleTimerRowFromMacros(fields.timerMacros, tick);
		if (
			(row.sid || row.syncbuzzer || ayWorklet.rowUsesOffsetWaveform(row)) &&
			ayWorklet.rowSupportsTimerPwm(row)
		) {
			return true;
		}
	}
	return false;
}

export function normalizeInstrumentTimerPwmFields(
	source: Partial<Pick<AyInstrumentFields, 'timerPwmDuty' | 'timerPwmSweepMin' | 'timerPwmSweep'>>
): Pick<AyInstrumentFields, 'timerPwmDuty' | 'timerPwmSweepMin' | 'timerPwmSweep'> {
	const timerPwmDuty = ayWorklet.clampTimerPwmDuty(
		source.timerPwmDuty ?? ayWorklet.DEFAULT_AY_TIMER_PWM_DUTY
	);
	const timerPwmSweep = ayWorklet.clampTimerPwmSweep(
		source.timerPwmSweep ?? ayWorklet.DEFAULT_AY_TIMER_PWM_SWEEP
	);
	return {
		timerPwmDuty,
		timerPwmSweepMin:
			timerPwmSweep <= 0
				? ayWorklet.DEFAULT_AY_TIMER_PWM_SWEEP_MIN
				: ayWorklet.clampTimerPwmSweepMin(
						source.timerPwmSweepMin ?? ayWorklet.DEFAULT_AY_TIMER_PWM_SWEEP_MIN,
						timerPwmDuty
					),
		timerPwmSweep
	};
}

export function effectiveInstrumentTimerPwmDuty(fields: AyInstrumentFields): number {
	return fields.timerPwmDuty;
}

export function effectiveInstrumentTimerPwmSweep(fields: AyInstrumentFields): number {
	return fields.timerPwmSweep;
}

export function effectiveInstrumentTimerPwmSweepMin(fields: AyInstrumentFields): number {
	return fields.timerPwmSweepMin;
}

export function timerPwmSweepPhaseToPoint(
	startPhase: number,
	minDuty: number,
	maxDuty: number,
	width: number,
	height: number,
	padding: number,
	shape: AyTimerPwmSweepShape = ayWorklet.DEFAULT_AY_TIMER_PWM_SWEEP_SHAPE
): { x: number; y: number; duty: number } {
	const min = ayWorklet.clampTimerPwmSweepMin(minDuty, maxDuty);
	const max = ayWorklet.clampTimerPwmDuty(maxDuty);
	const innerWidth = Math.max(1, width - padding * 2);
	const innerHeight = Math.max(1, height - padding * 2);
	const phase = ayWorklet.clampTimerPwmSweepStartPhase(startPhase);
	const duty = ayWorklet.pwmSweepDutyAtPhase(phase, shape, minDuty, maxDuty);
	const dutySpan = Math.max(1, max - min);
	const y = padding + innerHeight * (1 - (duty - min) / dutySpan);
	const x = padding + innerWidth * (phase / ayWorklet.AY_TIMER_PWM_SWEEP_START_PHASE_MAX);
	return { x, y, duty };
}

export function timerPwmSweepPointToPhase(x: number, width: number, padding: number): number {
	const innerWidth = Math.max(1, width - padding * 2);
	const relX = Math.max(0, Math.min(1, (x - padding) / innerWidth));
	return ayWorklet.clampTimerPwmSweepStartPhase(
		Math.round(relX * ayWorklet.AY_TIMER_PWM_SWEEP_START_PHASE_MAX)
	);
}

export function buildTimerPwmSweepShapePath(
	shape: AyTimerPwmSweepShape,
	minDuty: number,
	maxDuty: number,
	width: number,
	height: number,
	padding: number,
	segments = 64
): string {
	const min = ayWorklet.clampTimerPwmSweepMin(minDuty, maxDuty);
	const max = ayWorklet.clampTimerPwmDuty(maxDuty);
	const innerWidth = Math.max(1, width - padding * 2);
	const innerHeight = Math.max(1, height - padding * 2);
	const dutySpan = Math.max(1, max - min);
	const yForDuty = (duty: number) => padding + innerHeight * (1 - (duty - min) / dutySpan);

	const parts: string[] = [];
	for (let index = 0; index <= segments; index++) {
		const phase = Math.round((index / segments) * ayWorklet.AY_TIMER_PWM_SWEEP_START_PHASE_MAX);
		const duty = ayWorklet.pwmSweepDutyAtPhase(phase, shape, minDuty, maxDuty);
		const x = padding + innerWidth * (phase / ayWorklet.AY_TIMER_PWM_SWEEP_START_PHASE_MAX);
		const y = yForDuty(duty);
		parts.push(`${index === 0 ? 'M' : 'L'} ${x} ${y}`);
	}
	return parts.join(' ');
}

export function buildTimerPwmSweepShapeFillPath(
	shape: AyTimerPwmSweepShape,
	minDuty: number,
	maxDuty: number,
	width: number,
	height: number,
	padding: number,
	segments = 64
): string {
	const linePath = buildTimerPwmSweepShapePath(
		shape,
		minDuty,
		maxDuty,
		width,
		height,
		padding,
		segments
	);
	if (!linePath) {
		return '';
	}
	const innerHeight = Math.max(1, height - padding * 2);
	const baseY = padding + innerHeight;
	const innerWidth = Math.max(1, width - padding * 2);
	const rightX = padding + innerWidth;
	const leftX = padding;
	return `${linePath} L ${rightX} ${baseY} L ${leftX} ${baseY} Z`;
}

export function buildTimerPwmSweepTrianglePath(
	minDuty: number,
	maxDuty: number,
	width: number,
	height: number,
	padding: number
): string {
	return buildTimerPwmSweepShapePath('triangle', minDuty, maxDuty, width, height, padding, 2);
}

export function buildTimerPwmSweepTriangleFillPath(
	minDuty: number,
	maxDuty: number,
	width: number,
	height: number,
	padding: number
): string {
	return buildTimerPwmSweepShapeFillPath('triangle', minDuty, maxDuty, width, height, padding, 2);
}

export function sanitizeTimerPwmPercentInput(
	raw: string,
	max: number,
	maxDigits = AY_TIMER_PWM_PERCENT_MAX_DIGITS
): string {
	const digits = raw.replace(/\D/g, '').slice(0, maxDigits);
	if (digits === '') {
		return '';
	}
	const parsed = Number.parseInt(digits, 10);
	if (!Number.isFinite(parsed)) {
		return '';
	}
	if (parsed > max) {
		return String(max);
	}
	return digits;
}

export function sanitizeTimerPwmSweepInput(
	raw: string,
	max: number,
	asHex: boolean,
	maxDigits = AY_TIMER_PWM_PERCENT_MAX_DIGITS
): string {
	const digits = asHex
		? raw.replace(/[^0-9a-fA-F]/g, '').slice(0, maxDigits)
		: raw.replace(/\D/g, '').slice(0, maxDigits);
	if (digits === '') {
		return '';
	}
	const parsed = asHex ? Number.parseInt(digits, 16) : Number.parseInt(digits, 10);
	if (!Number.isFinite(parsed)) {
		return '';
	}
	if (parsed > max) {
		return asHex ? max.toString(16).toUpperCase() : String(max);
	}
	return asHex ? digits.toUpperCase() : digits;
}

export function isTimerWaveformLowPhase(stepValue: number): boolean {
	return (stepValue & 0xf) === 0;
}

export function timerPwmStepPeriod(
	stepValue: number,
	highPeriod: number,
	lowPeriod: number
): number {
	return isTimerWaveformLowPhase(stepValue) ? lowPeriod : highPeriod;
}

export function resolveExclusiveTimerEffects(row: AyTimerRow): AyTimerRow {
	return ayWorklet.resolveSidSyncbuzzerExclusive(row);
}

export function sampleTimerRowFromMacros(
	timerMacros: InstrumentMacros,
	tick: number
): AyTimerRow {
	const row = sampleInstrumentRowFromMacros(timerMacros, tick, AY_TIMER_MACRO_FIELDS);
	return ayWorklet.normalizeTimerRow(row as LegacyTimerRow | undefined);
}

export function sampleTimerRowFromInstrument(instrument: Instrument, tick: number): AyTimerRow {
	const extended = instrument as ExtendedInstrument;
	return sampleTimerRowFromMacros(
		resolveTimerInstrumentMacros(extended, AY_TIMER_MACRO_FIELDS),
		tick
	);
}

export function normalizeLegacyTimerRow(row: Record<string, unknown> | undefined): AyTimerRow {
	return ayWorklet.normalizeTimerRow(row as LegacyTimerRow | undefined);
}

export function formatAyTimerWaveform(waveform: readonly number[], asHex: boolean): string {
	return waveform
		.map((value) => (asHex ? (value & 0xf).toString(16).toUpperCase() : String(value & 0xf)))
		.join(' ');
}

export function formatAyFmWaveform(
	waveform: readonly number[],
	asHex: boolean,
	mode: AyFmOffsetMode = 'semitone'
): string {
	return waveform
		.map((value) => {
			const clamped = ayWorklet.clampFmWaveformValue(value, mode);
			if (asHex) {
				const sign = clamped < 0 ? '-' : '';
				return sign + Math.abs(clamped).toString(16).toUpperCase();
			}
			return String(clamped);
		})
		.join(' ');
}

export function isIncompleteSignedNumericToken(part: string): boolean {
	return part === '-' || part === '+' || /^-0+$/.test(part);
}

function parseFmWaveformToken(part: string, asHex: boolean): number | null {
	if (isIncompleteSignedNumericToken(part)) {
		return null;
	}
	if (asHex) {
		let sign = 1;
		let temp = part;
		if (temp.startsWith('-')) {
			sign = -1;
			temp = temp.substring(1);
		}
		if (temp.length === 0 || (sign < 0 && /^0+$/.test(temp))) {
			return null;
		}
		if (!/^[0-9a-fA-F]+$/.test(temp)) {
			return null;
		}
		return sign * parseInt(temp, 16);
	}
	if (!/^-?\d+$/.test(part)) {
		return null;
	}
	return parseInt(part, 10);
}

export function parseAyFmWaveformPartial(
	text: string,
	asHex: boolean,
	mode: AyFmOffsetMode = 'semitone'
): number[] | null {
	if (!text.trim()) {
		return null;
	}
	const min =
		mode === 'period' ? ayWorklet.AY_FM_PERIOD_OFFSET_MIN : ayWorklet.AY_FM_SEMITONE_MIN;
	const max =
		mode === 'period' ? ayWorklet.AY_FM_PERIOD_OFFSET_MAX : ayWorklet.AY_FM_SEMITONE_MAX;
	const parts = text.trimEnd().split(/\s+/).filter((part) => part.length > 0);
	const values: number[] = [];
	for (const part of parts) {
		const parsed = parseFmWaveformToken(part, asHex);
		if (parsed === null || parsed < min || parsed > max) {
			break;
		}
		values.push(parsed);
		if (values.length >= ayWorklet.AY_TIMER_WAVEFORM_MAX_LENGTH) {
			break;
		}
	}
	return values.length > 0 ? values : null;
}

export function parseAyFmWaveform(
	text: string,
	asHex: boolean,
	mode: AyFmOffsetMode = 'semitone'
): number[] | null {
	const values = parseAyFmWaveformPartial(text, asHex, mode);
	if (!values) {
		return null;
	}
	const trimmed = text.trim();
	if (!trimmed) {
		return null;
	}
	const parts = trimmed.split(/\s+/).filter((part) => part.length > 0);
	if (parts.length !== values.length) {
		return null;
	}
	for (let index = 0; index < parts.length; index++) {
		const parsed = parseFmWaveformToken(parts[index], asHex);
		if (parsed === null || parsed !== values[index]) {
			return null;
		}
	}
	return values;
}

function parseWaveformToken(part: string, asHex: boolean): number | null {
	if (asHex) {
		if (!/^[0-9a-fA-F]+$/.test(part)) {
			return null;
		}
		return parseInt(part, 16);
	}
	if (!/^\d+$/.test(part)) {
		return null;
	}
	return parseInt(part, 10);
}

export function parseAyTimerWaveformPartial(text: string, asHex: boolean): number[] | null {
	if (!text.trim()) {
		return null;
	}
	const parts = text.trimEnd().split(/\s+/).filter((part) => part.length > 0);
	const values: number[] = [];
	for (const part of parts) {
		const parsed = parseWaveformToken(part, asHex);
		if (parsed === null || parsed < 0 || parsed > 15) {
			break;
		}
		values.push(parsed);
		if (values.length >= ayWorklet.AY_TIMER_WAVEFORM_MAX_LENGTH) {
			break;
		}
	}
	return values.length > 0 ? values : null;
}

export function parseAyTimerWaveform(text: string, asHex: boolean): number[] | null {
	const values = parseAyTimerWaveformPartial(text, asHex);
	if (!values) {
		return null;
	}
	const trimmed = text.trim();
	if (!trimmed) {
		return null;
	}
	const parts = trimmed.split(/\s+/).filter((part) => part.length > 0);
	if (parts.length !== values.length) {
		return null;
	}
	for (let index = 0; index < parts.length; index++) {
		const parsed = parseWaveformToken(parts[index], asHex);
		if (parsed === null || parsed !== values[index]) {
			return null;
		}
	}
	return values;
}

export function copyAyInstrumentPayload(
	source: Instrument & Partial<AyInstrumentFields>,
	target: Instrument & Partial<AyInstrumentFields>
): void {
	const normalized = ayWorklet.normalizeAyInstrumentFields(source as Instrument);
	const timerMacros = cloneInstrumentMacros((source as ExtendedInstrument).timerMacros);
	if (timerMacros) {
		(target as ExtendedInstrument).timerMacros = timerMacros;
	} else {
		delete (target as ExtendedInstrument).timerMacros;
	}
	target.timerPwmDuty = normalized.timerPwmDuty;
	target.timerPwmSweepMin = normalized.timerPwmSweepMin;
	target.timerPwmSweep = normalized.timerPwmSweep;
	target.timerPwmPreserveOnNewNote = normalized.timerPwmPreserveOnNewNote;
	target.timerPwmSweepStartPhase = normalized.timerPwmSweepStartPhase;
	target.timerPwmSweepShape = normalized.timerPwmSweepShape;
	delete (target as unknown as Record<string, unknown>).timerPwmReverseSweep;
	copyInstrumentSampleFields(source, target);
}
