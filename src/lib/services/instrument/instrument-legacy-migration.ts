import type { InstrumentMacroField, InstrumentMacros } from '../../chips/base/instrument-macros';
import {
	hasKnownInstrumentMacros,
	instrumentMacroUpdates,
	instrumentRowsToMacros
} from '../../chips/base/instrument-macros';
import type { InstrumentRecord } from '../../chips/base/instrument-spec';
import { DEFAULT_CHIP_TYPE } from '../../chips/chip-registration';
import { getInstrumentSpec } from '../../chips/instrument-registry';
import { Instrument } from '../../models/song';

export type LegacyInstrument = Instrument & {
	rows?: InstrumentRecord[];
	loop?: number;
};

function migrateMixerMacros(
	instrument: LegacyInstrument,
	fields: readonly InstrumentMacroField[]
): InstrumentMacros | undefined {
	if (fields.length === 0) {
		return instrument.macros;
	}
	if (instrument.macros && hasKnownInstrumentMacros(instrument.macros, fields)) {
		return instrumentMacroUpdates(instrument.macros, fields).macros;
	}
	if (!instrument.rows?.length) {
		return undefined;
	}
	return instrumentRowsToMacros(instrument.rows, instrument.loop ?? 0, fields);
}

export function migrateLegacyInstrument(instrument: LegacyInstrument): Instrument {
	const chipType = instrument.chipType || DEFAULT_CHIP_TYPE;
	const spec = getInstrumentSpec(chipType);
	const mixerMacros = migrateMixerMacros(instrument, spec.mixerMacroFields);
	const migrated = Object.assign(new Instrument(instrument.id, instrument.name, chipType), {
		...instrument
	}) as LegacyInstrument;
	delete migrated.rows;
	delete migrated.loop;

	if (mixerMacros) {
		migrated.macros = mixerMacros;
	}
	spec.migrateLegacyPayload(instrument, migrated);

	return migrated;
}

export function instrumentFromLegacy(
	id: string,
	name: string,
	chipType: string,
	legacy: Omit<LegacyInstrument, 'id' | 'name' | 'chipType'> = {}
): Instrument {
	return migrateLegacyInstrument({
		...new Instrument(id, name, chipType),
		...legacy
	} as LegacyInstrument);
}
