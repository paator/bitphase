import type { Instrument } from '../../models/song';
import { readOpllInstrument } from './instrument-spec';
import { OPLL_CUSTOM_PATCH, OPLL_DRUMS_PATCH } from './patch';
import { shownOpllVoice } from './voice-edit';

const SUSTAIN_RELEASE_MS = 1200;
const CONSTANT_RELEASE_MS = 310;
const CONSTANT_RELEASE_RATE = 7;
const LONGEST_TAIL_MS = 4000;

export function opllReleaseTailMs(instrument: Instrument): number {
	const opll = readOpllInstrument(instrument);
	const macroSustains = instrument.macros?.sustain?.values.some(Boolean) ?? false;
	if (opll.sustain || macroSustains) return SUSTAIN_RELEASE_MS;
	if (opll.patch === OPLL_DRUMS_PATCH) return CONSTANT_RELEASE_MS;
	const { carrier } = shownOpllVoice(opll);
	if (opll.patch !== OPLL_CUSTOM_PATCH) return carrierTailMs(carrier.sustained, carrier.rr);
	const holds = macroValuesOrOwn(instrument, 'carrierHold', Number(carrier.sustained)).some(
		Boolean
	);
	const slowestRelease = Math.min(...macroValuesOrOwn(instrument, 'carrierRelease', carrier.rr));
	return carrierTailMs(holds, slowestRelease);
}

function macroValuesOrOwn(instrument: Instrument, id: string, own: number): number[] {
	const values = instrument.macros?.[id]?.values ?? [];
	return values.length === 0
		? [own]
		: values.map((value) => (Number(value) < 0 ? own : Number(value)));
}

function carrierTailMs(isSustained: boolean, releaseRate: number): number {
	if (!isSustained) return CONSTANT_RELEASE_MS;
	if (releaseRate === 0) return LONGEST_TAIL_MS;
	return Math.min(
		LONGEST_TAIL_MS,
		CONSTANT_RELEASE_MS * 2 ** (CONSTANT_RELEASE_RATE - releaseRate)
	);
}
