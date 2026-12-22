import { Instrument } from '../../models/song';
import { cloneInstrumentMacros, parseInstrumentMacros } from '../../chips/base/instrument-macros';
import type { InstrumentMacros } from '../../chips/base/instrument-macros';
import type { InstrumentRecord } from '../../chips/base/instrument-spec';
import { getAllInstrumentSpecs, getInstrumentSpec } from '../../chips/instrument-registry';
import { migrateLegacyInstrument } from '../instrument/instrument-legacy-migration';
import { parseHexColor } from '../../utils/hex-color';
import { resolveInstrumentChipType } from './instrument-filter';

export type InstrumentPresetPayload = InstrumentRecord & {
	chipType?: string;
	rows?: InstrumentRecord[];
	loop?: number;
	name: string;
	color?: string;
	macros?: InstrumentMacros;
};

export function serializeInstrumentPreset(instrument: Instrument): InstrumentPresetPayload {
	const extras = getInstrumentSpec(resolveInstrumentChipType(instrument)).exportPayload(
		instrument
	);
	const macros = cloneInstrumentMacros(instrument.macros);
	return {
		chipType: instrument.chipType,
		name: instrument.name,
		...(instrument.color ? { color: instrument.color } : {}),
		...(macros ? { macros } : {}),
		...extras
	};
}

function readAnyChipPayload(record: InstrumentRecord): InstrumentRecord {
	return Object.assign({}, ...getAllInstrumentSpecs().map((spec) => spec.readPayload(record)));
}

export function parseInstrumentPreset(parsed: unknown): InstrumentPresetPayload | null {
	const item = Array.isArray(parsed) ? parsed[0] : parsed;
	if (item == null || typeof item !== 'object') return null;

	const record = item as InstrumentRecord;
	const macros = parseInstrumentMacros(record.macros);
	const rows = Array.isArray(record.rows) ? (record.rows as InstrumentRecord[]) : undefined;
	const extras = readAnyChipPayload(record);
	const color = typeof record.color === 'string' ? parseHexColor(record.color) : null;
	if (!rows && !macros && Object.keys(extras).length === 0) {
		return null;
	}

	return {
		...(typeof record.chipType === 'string' ? { chipType: record.chipType } : {}),
		...(rows ? { rows } : {}),
		loop: typeof record.loop === 'number' ? record.loop : 0,
		name: record.name != null ? String(record.name) : '',
		...(color ? { color } : {}),
		...(macros ? { macros } : {}),
		...extras
	};
}

export function instrumentFromPreset(
	payload: InstrumentPresetPayload,
	id: string,
	chipType: string
): Instrument {
	const instrument = new Instrument(id, payload.name, chipType);
	if (payload.color) {
		const color = parseHexColor(payload.color);
		if (color) instrument.color = color;
	}
	const macros = cloneInstrumentMacros(payload.macros);
	if (macros) {
		instrument.macros = macros;
	}
	const extras: InstrumentRecord = getInstrumentSpec(chipType).readPayload(payload);
	if (payload.rows) extras.rows = payload.rows.map((row) => ({ ...row }));
	if (payload.loop !== undefined) extras.loop = payload.loop;
	return migrateLegacyInstrument({ ...instrument, ...extras });
}

export function applyInstrumentPreset(
	instruments: Instrument[],
	payload: InstrumentPresetPayload,
	id: string,
	chipType: string
): Instrument[] | null {
	const index = instruments.findIndex((instrument) => instrument.id === id);
	if (index < 0) return null;

	const updated = [...instruments];
	updated[index] = Object.assign(instrumentFromPreset(payload, id, chipType), {
		songIndex: instruments[index].songIndex
	});
	return updated;
}
