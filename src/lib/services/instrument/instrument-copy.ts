import { Instrument } from '../../models/song';
import { cloneInstrumentMacros } from '../../chips/base/instrument-macros';
import { getInstrumentSpec } from '../../chips/instrument-registry';
import { resolveInstrumentChipType } from './instrument-filter';

export function cloneInstrument(
	source: Instrument,
	identity: { id?: string; name?: string } = {}
): Instrument {
	const chipType = resolveInstrumentChipType(source);
	const cloned = new Instrument(identity.id ?? source.id, identity.name ?? source.name, chipType);
	if (source.songIndex !== undefined) {
		cloned.songIndex = source.songIndex;
	}
	if (source.color) {
		cloned.color = source.color;
	}
	const macros = cloneInstrumentMacros(source.macros);
	if (macros) {
		cloned.macros = macros;
	}
	getInstrumentSpec(chipType).copyPayload(source, cloned);
	return cloned;
}

export function isInstrumentUsed(instrument: Instrument): boolean {
	if (getInstrumentSpec(resolveInstrumentChipType(instrument)).hasPayload(instrument)) {
		return true;
	}
	return Object.values(instrument.macros ?? {}).some((macro) => macro.values.length > 0);
}
