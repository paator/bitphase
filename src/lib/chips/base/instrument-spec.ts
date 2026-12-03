import { Instrument } from '../../models/song';
import type { InstrumentMacroField } from './instrument-macros';

export type InstrumentRecord = Record<string, unknown>;

export function asInstrumentRecord(instrument: Instrument): InstrumentRecord {
	return instrument as unknown as InstrumentRecord;
}

export class ChipInstrumentSpec {
	constructor(readonly mixerMacroFields: readonly InstrumentMacroField[] = []) {}

	normalizeLegacyRow(row: InstrumentRecord): InstrumentRecord {
		return { ...row };
	}

	readPayload(_record: InstrumentRecord): InstrumentRecord {
		return {};
	}

	copyPayload(_source: Instrument, _target: Instrument): void {}

	exportPayload(instrument: Instrument): InstrumentRecord {
		const target = new Instrument(instrument.id, instrument.name, instrument.chipType);
		const identityKeys = new Set(Object.keys(target));
		this.copyPayload(instrument, target);
		return Object.fromEntries(
			Object.entries(asInstrumentRecord(target)).filter(([key]) => !identityKeys.has(key))
		);
	}

	hasPayload(_instrument: Instrument): boolean {
		return false;
	}

	migrateLegacyPayload(_source: Instrument, _target: Instrument): void {}
}
