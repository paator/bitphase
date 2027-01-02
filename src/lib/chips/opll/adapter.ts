import { YmfmConverter } from '../ymfm/adapter';
import { OPLL_CHIP_SCHEMA } from './schema';

export class OPLLConverter extends YmfmConverter {
	constructor() {
		super(OPLL_CHIP_SCHEMA);
	}
}
