import type { Instrument } from '../../models/song';
import type { InstrumentMacroField } from '../base/instrument-macros';
import {
	asInstrumentRecord,
	ChipInstrumentSpec,
	type InstrumentRecord
} from '../base/instrument-spec';

export class YmfmInstrumentSpec<Voice> extends ChipInstrumentSpec {
	constructor(
		readonly payloadKey: string,
		private readonly normalize: (value: unknown) => Voice,
		macroFields: readonly InstrumentMacroField[]
	) {
		super(macroFields);
	}

	read(instrument: Instrument): Voice {
		return this.normalize(asInstrumentRecord(instrument)[this.payloadKey]);
	}

	write(instrument: Instrument, voice: Voice): Instrument {
		return { ...instrument, [this.payloadKey]: voice } as Instrument;
	}

	override readPayload(record: InstrumentRecord): InstrumentRecord {
		const stored = record[this.payloadKey];
		return stored === undefined ? {} : { [this.payloadKey]: this.normalize(stored) };
	}

	override copyPayload(source: Instrument, target: Instrument): void {
		if (this.hasPayload(source)) {
			asInstrumentRecord(target)[this.payloadKey] = this.read(source);
		}
	}

	override hasPayload(instrument: Instrument): boolean {
		return asInstrumentRecord(instrument)[this.payloadKey] !== undefined;
	}
}
