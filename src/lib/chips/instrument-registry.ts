import { ChipInstrumentSpec } from './base/instrument-spec';
import { CHIP_TYPES } from './chip-registration';
import { getCoreChipByType } from './core-chips';

const MACRO_ONLY_SPEC = new ChipInstrumentSpec();

export function getInstrumentSpec(chipType: string): ChipInstrumentSpec {
	return getCoreChipByType(chipType)?.instrument ?? MACRO_ONLY_SPEC;
}

export function getAllInstrumentSpecs(): ChipInstrumentSpec[] {
	return CHIP_TYPES.map((type) => getCoreChipByType(type)!.instrument);
}
