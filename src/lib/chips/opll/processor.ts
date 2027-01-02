import type { Chip } from '../types';
import { YmfmProcessor } from '../ymfm/processor';
import { OPLL_INSTRUMENT_SPEC } from './instrument-spec';

export class OPLLProcessor extends YmfmProcessor {
	constructor(chip: Chip) {
		super(chip, OPLL_INSTRUMENT_SPEC);
	}
}
