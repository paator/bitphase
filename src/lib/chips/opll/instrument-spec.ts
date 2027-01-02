import type { Instrument } from '../../models/song';
import { YmfmInstrumentSpec } from '../ymfm/instrument-spec';
import { OPLL_MACRO_FIELDS } from './macros';
import { normalizeOpllInstrument, type OpllInstrument } from './patch';

export const OPLL_INSTRUMENT_SPEC = new YmfmInstrumentSpec(
	'opll',
	normalizeOpllInstrument,
	OPLL_MACRO_FIELDS
);

export function readOpllInstrument(instrument: Instrument): OpllInstrument {
	return OPLL_INSTRUMENT_SPEC.read(instrument);
}
