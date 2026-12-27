import type { Instrument } from '../../models/song';
import { readOpllInstrument } from './instrument-spec';
import { OPLL_CUSTOM_PATCH, opllRomVoice } from './patch';

const SUSTAIN_RELEASE_MS = 1200;
const CONSTANT_RELEASE_MS = 310;
const CONSTANT_RELEASE_RATE = 7;
const LONGEST_TAIL_MS = 4000;

/** How long the chip lets a note ring after key off. The times are from the YM2413 manual. */
export function opllReleaseTailMs(instrument: Instrument): number {
	const { patch, sustain, voice } = readOpllInstrument(instrument);
	const macroSustains = instrument.macros?.sustain?.values.some(Boolean) ?? false;
	if (sustain || macroSustains) return SUSTAIN_RELEASE_MS;
	const { carrier } = patch === OPLL_CUSTOM_PATCH ? voice : opllRomVoice(patch);
	if (!carrier.sustained) return CONSTANT_RELEASE_MS;
	if (carrier.rr === 0) return LONGEST_TAIL_MS;
	return Math.min(
		LONGEST_TAIL_MS,
		CONSTANT_RELEASE_MS * 2 ** (CONSTANT_RELEASE_RATE - carrier.rr)
	);
}
