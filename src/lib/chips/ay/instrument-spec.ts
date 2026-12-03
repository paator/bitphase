import type { Instrument } from '../../models/song';
import {
	asInstrumentRecord,
	ChipInstrumentSpec,
	type InstrumentRecord
} from '../base/instrument-spec';
import {
	hasKnownInstrumentMacros,
	instrumentMacroUpdates,
	instrumentRowsToMacros,
	parseInstrumentMacros,
	type InstrumentMacros
} from '../base/instrument-macros';
import { isValidInstrumentSampleByteLength } from '../../utils/audio-sample-decode';
import { AY_MIXER_MACRO_FIELDS } from './mixer-macros';
import { AY_TIMER_MACRO_FIELDS } from './ay-timer-macros';
import { copyAyInstrumentPayload, normalizeLegacyTimerRow } from './instrument';
import { instrumentHasSample, normalizeSamplePlaybackBounds } from './sample-region';

const NUMERIC_PWM_KEYS = ['timerPwmDuty', 'timerPwmSweepMin', 'timerPwmSweep'] as const;
const BOOLEAN_PWM_KEYS = ['timerPwmPreserveOnNewNote', 'timerPwmReverseSweep'] as const;

function readTimerRows(value: unknown): InstrumentRecord[] | undefined {
	if (!Array.isArray(value)) return undefined;
	return value.map((row) =>
		row && typeof row === 'object' ? { ...(row as InstrumentRecord) } : {}
	);
}

function readPwmFields(record: InstrumentRecord, payload: InstrumentRecord): void {
	for (const key of NUMERIC_PWM_KEYS) {
		if (typeof record[key] === 'number') payload[key] = record[key];
	}
	for (const key of BOOLEAN_PWM_KEYS) {
		if (record[key] !== undefined) payload[key] = record[key] === true;
	}
	if (typeof record.timerPwmSweepStartPhase === 'number') {
		payload.timerPwmSweepStartPhase = record.timerPwmSweepStartPhase;
	}
	if (typeof record.timerPwmSweepShape === 'string') {
		payload.timerPwmSweepShape = record.timerPwmSweepShape;
	}
}

function readSampleFields(record: InstrumentRecord, payload: InstrumentRecord): void {
	if (!Array.isArray(record.sampleData) || record.sampleData.length === 0) return;
	const sampleData = record.sampleData.map((value) =>
		typeof value === 'number' ? value & 0xff : 0
	);
	if (!isValidInstrumentSampleByteLength(sampleData.length)) return;
	payload.sampleData = sampleData;
	if (typeof record.sampleRate === 'number' && record.sampleRate > 0) {
		payload.sampleRate = record.sampleRate;
	}
	const bounds = normalizeSamplePlaybackBounds({
		sampleData,
		sampleStart: (record.sampleStart ?? record.sampleLoop) as number | undefined,
		sampleEnd: record.sampleEnd as number | undefined,
		sampleLoopStart: (record.sampleLoopStart ?? record.sampleLoop) as number | undefined,
		sampleLength: record.sampleLength as number | undefined,
		sampleLoop: record.sampleLoop as number | undefined
	});
	if (bounds) {
		payload.sampleStart = bounds.start;
		payload.sampleEnd = bounds.end;
		payload.sampleLoopStart = bounds.loopStart;
	}
	payload.sampleLoopEnabled = record.sampleLoopEnabled !== false;
}

function migrateTimerMacros(source: InstrumentRecord): InstrumentMacros | undefined {
	const stored = source.timerMacros as InstrumentMacros | undefined;
	if (stored && hasKnownInstrumentMacros(stored, AY_TIMER_MACRO_FIELDS)) {
		return instrumentMacroUpdates(stored, AY_TIMER_MACRO_FIELDS).macros;
	}
	const timerRows = source.timerRows as InstrumentRecord[] | undefined;
	if (!timerRows?.length) return undefined;
	const loop = (source.timerLoop ?? source.loop ?? 0) as number;
	return instrumentRowsToMacros(
		timerRows.map((row) => normalizeLegacyTimerRow(row)),
		loop,
		AY_TIMER_MACRO_FIELDS
	);
}

function migrateLegacyPwmFields(source: InstrumentRecord, target: InstrumentRecord): void {
	if (NUMERIC_PWM_KEYS.some((key) => target[key] !== undefined)) return;
	const timerRows = source.timerRows as InstrumentRecord[] | undefined;
	const pwmRow = timerRows?.find((row) =>
		NUMERIC_PWM_KEYS.some((key) => row?.[key] !== undefined)
	);
	if (!pwmRow) return;
	for (const key of NUMERIC_PWM_KEYS) {
		if (pwmRow[key] !== undefined) target[key] = Number(pwmRow[key]);
	}
}

class AyInstrumentSpec extends ChipInstrumentSpec {
	constructor() {
		super(AY_MIXER_MACRO_FIELDS);
	}

	override normalizeLegacyRow(row: InstrumentRecord): InstrumentRecord {
		return {
			tone: row.tone ?? false,
			noise: row.noise ?? false,
			envelope: row.envelope ?? false,
			toneAdd: row.toneAdd ?? 0,
			noiseAdd: row.noiseAdd ?? 0,
			envelopeAdd: row.envelopeAdd ?? 0,
			envelopeAccumulation: row.envelopeAccumulation ?? false,
			volume: row.volume ?? 0,
			loop: row.loop ?? false,
			amplitudeSliding: row.amplitudeSliding ?? false,
			amplitudeSlideUp: row.amplitudeSlideUp ?? false,
			toneAccumulation: row.toneAccumulation ?? false,
			noiseAccumulation: row.noiseAccumulation ?? false,
			envelopeShape: row.envelopeShape ?? 0,
			retriggerEnvelope: row.retriggerEnvelope ?? false
		};
	}

	override readPayload(record: InstrumentRecord): InstrumentRecord {
		const payload: InstrumentRecord = {};
		const timerRows = readTimerRows(record.timerRows);
		if (timerRows) payload.timerRows = timerRows;
		if (typeof record.timerLoop === 'number') payload.timerLoop = record.timerLoop;
		const timerMacros = parseInstrumentMacros(record.timerMacros);
		if (timerMacros) payload.timerMacros = timerMacros;
		readPwmFields(record, payload);
		readSampleFields(record, payload);
		return payload;
	}

	override copyPayload(source: Instrument, target: Instrument): void {
		copyAyInstrumentPayload(source, target);
	}

	override hasPayload(instrument: Instrument): boolean {
		if (instrumentHasSample(instrument as { sampleData?: number[] })) return true;
		const timerMacros = (instrument as { timerMacros?: InstrumentMacros }).timerMacros;
		return Boolean(
			timerMacros && Object.values(timerMacros).some((macro) => macro.values.length > 0)
		);
	}

	override migrateLegacyPayload(source: Instrument, target: Instrument): void {
		const sourceRecord = asInstrumentRecord(source);
		const targetRecord = asInstrumentRecord(target);
		const timerMacros = migrateTimerMacros(sourceRecord);
		if (timerMacros) targetRecord.timerMacros = timerMacros;
		migrateLegacyPwmFields(sourceRecord, targetRecord);
		delete targetRecord.timerRows;
		delete targetRecord.timerLoop;
	}
}

export const AY_INSTRUMENT_SPEC = new AyInstrumentSpec();
