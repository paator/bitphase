import type { Instrument } from '../../models/song';
import { ChipInstrumentSpec, type InstrumentRecord } from '../base/instrument-spec';
import { OPLL_MACRO_FIELDS } from './macros';
import { normalizeOpllInstrument, type OpllInstrument } from './patch';

type OpllFields = { opll?: OpllInstrument };

export function readOpllInstrument(instrument: Instrument): OpllInstrument {
	return normalizeOpllInstrument((instrument as Instrument & OpllFields).opll);
}

class OpllInstrumentSpec extends ChipInstrumentSpec {
	constructor() {
		super(OPLL_MACRO_FIELDS);
	}

	override readPayload(record: InstrumentRecord): InstrumentRecord {
		return record.opll === undefined ? {} : { opll: normalizeOpllInstrument(record.opll) };
	}

	override copyPayload(source: Instrument, target: Instrument): void {
		if (this.hasPayload(source)) {
			(target as Instrument & OpllFields).opll = readOpllInstrument(source);
		}
	}

	override hasPayload(instrument: Instrument): boolean {
		return (instrument as Instrument & OpllFields).opll !== undefined;
	}
}

export const OPLL_INSTRUMENT_SPEC = new OpllInstrumentSpec();
