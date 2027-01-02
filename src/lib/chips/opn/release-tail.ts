import type { Instrument } from '../../models/song';
import { fmReleaseTailMs, macroValuesOrOwn, type FmReleaseReference } from '../ymfm/release-tail';
import { readOpnInstrument } from './instrument-spec';
import { isOpnCarrier } from './patch';

const RELEASE_TO_SILENCE: FmReleaseReference = { rate: 7, milliseconds: 700 };

export function opnReleaseTailMs(instrument: Instrument): number {
	const { algorithm, operators } = readOpnInstrument(instrument);
	const releases = operators.flatMap(({ enabled, rr }, index) =>
		enabled && isOpnCarrier(algorithm, index)
			? macroValuesOrOwn(instrument, `operator${index + 1}Release`, rr)
			: []
	);
	return releases.length === 0 ? 0 : fmReleaseTailMs(Math.min(...releases), RELEASE_TO_SILENCE);
}
