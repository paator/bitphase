import type { Instrument } from '../../models/song';

const LONGEST_TAIL_MS = 4000;

export type FmReleaseReference = { rate: number; milliseconds: number };

export function macroValuesOrOwn(instrument: Instrument, id: string, own: number): number[] {
	const values = instrument.macros?.[id]?.values ?? [];
	return values.length === 0
		? [own]
		: values.map((value) => (Number(value) < 0 ? own : Number(value)));
}

export function fmReleaseTailMs(releaseRate: number, reference: FmReleaseReference): number {
	if (releaseRate === 0) return LONGEST_TAIL_MS;
	return Math.min(LONGEST_TAIL_MS, reference.milliseconds * 2 ** (reference.rate - releaseRate));
}
