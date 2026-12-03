import type { Instrument } from '../../models/song';
import { ChipInstrumentSpec, type InstrumentRecord } from '../base/instrument-spec';
import { NES_APU_MACRO_FIELDS } from './apu-macros';
import { normalizeNesInstrumentRow } from './instrument';
import {
	copyNesDpcmFields,
	instrumentHasDpcm,
	normalizeDpcmSamples,
	type NesDpcmAssignment,
	type NesDpcmSample
} from './dpcm';

type DpcmFields = {
	dpcmSamples?: NesDpcmSample[];
	dpcmAssignments?: (NesDpcmAssignment | null)[];
};

class NesInstrumentSpec extends ChipInstrumentSpec {
	constructor() {
		super(NES_APU_MACRO_FIELDS);
	}

	override normalizeLegacyRow(row: InstrumentRecord): InstrumentRecord {
		return normalizeNesInstrumentRow(row);
	}

	override readPayload(record: InstrumentRecord): InstrumentRecord {
		const payload: DpcmFields = {};
		copyNesDpcmFields(
			{
				dpcmSamples: normalizeDpcmSamples(record.dpcmSamples),
				dpcmAssignments: record.dpcmAssignments
			},
			payload
		);
		return payload;
	}

	override copyPayload(source: Instrument, target: Instrument): void {
		copyNesDpcmFields(source as Instrument & DpcmFields, target as Instrument & DpcmFields);
	}

	override hasPayload(instrument: Instrument): boolean {
		return instrumentHasDpcm(instrument as DpcmFields);
	}
}

export const NES_INSTRUMENT_SPEC = new NesInstrumentSpec();
