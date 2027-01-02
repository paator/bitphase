import type { Instrument } from '../../models/song';
import { fmReleaseTailMs, macroValuesOrOwn, type FmReleaseReference } from '../ymfm/release-tail';
import { readOpllInstrument } from './instrument-spec';
import { OPLL_CUSTOM_PATCH, OPLL_DRUMS_PATCH } from './patch';
import { shownOpllVoice } from './voice-edit';

const SUSTAIN_RELEASE_MS = 1200;
const CONSTANT_RELEASE: FmReleaseReference = { rate: 7, milliseconds: 310 };

export function opllReleaseTailMs(instrument: Instrument): number {
	const opll = readOpllInstrument(instrument);
	const macroSustains = instrument.macros?.sustain?.values.some(Boolean) ?? false;
	if (opll.sustain || macroSustains) return SUSTAIN_RELEASE_MS;
	if (opll.patch === OPLL_DRUMS_PATCH) return CONSTANT_RELEASE.milliseconds;
	const { carrier } = shownOpllVoice(opll);
	if (opll.patch !== OPLL_CUSTOM_PATCH) return carrierTailMs(carrier.sustained, carrier.rr);
	const holds = macroValuesOrOwn(instrument, 'carrierHold', Number(carrier.sustained)).some(
		Boolean
	);
	const slowestRelease = Math.min(...macroValuesOrOwn(instrument, 'carrierRelease', carrier.rr));
	return carrierTailMs(holds, slowestRelease);
}

function carrierTailMs(isSustained: boolean, releaseRate: number): number {
	return isSustained
		? fmReleaseTailMs(releaseRate, CONSTANT_RELEASE)
		: CONSTANT_RELEASE.milliseconds;
}
