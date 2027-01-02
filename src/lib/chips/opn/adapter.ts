import { YmfmConverter } from '../ymfm/adapter';
import { OPN_CHIP_SCHEMA } from './schema';

export class OPNConverter extends YmfmConverter {
	constructor() {
		super(OPN_CHIP_SCHEMA);
	}
}
