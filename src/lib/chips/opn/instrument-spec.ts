import type { Instrument } from '../../models/song';
import { YmfmInstrumentSpec } from '../ymfm/instrument-spec';
import { OPN_MACRO_FIELDS } from './macros';
import { normalizeOpnInstrument, type OpnInstrument } from './patch';

export const OPN_INSTRUMENT_SPEC = new YmfmInstrumentSpec(
	'opn',
	normalizeOpnInstrument,
	OPN_MACRO_FIELDS
);

export function readOpnInstrument(instrument: Instrument): OpnInstrument {
	return OPN_INSTRUMENT_SPEC.read(instrument);
}
