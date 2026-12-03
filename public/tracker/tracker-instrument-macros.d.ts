export const INSTRUMENT_MACRO_MAX_LENGTH: number;
export const INSTRUMENT_MACRO_NO_RELEASE: number;

export type WorkletInstrumentMacro = {
	values: readonly (boolean | number | string)[];
	loop: number;
	release?: number;
};

export function clampInstrumentMacroLoop(loop: number, length: number): number;

export function sampleInstrumentMacroIndex(
	tick: number,
	length: number,
	loop: number,
	release?: number,
	releaseTick?: number
): number;

export function resolveAyMixerMacros(instrument: object): Record<string, WorkletInstrumentMacro>;
export function resolveAyTimerMacros(instrument: object): Record<string, WorkletInstrumentMacro>;
export function sampleAyMixerRow(
	instrument: object,
	tick: number,
	releaseTick?: number
): Record<string, unknown>;
export function sampleAyTimerRow(
	instrument: object,
	tick: number,
	releaseTick?: number
): Record<string, unknown>;

export function resolveNesApuMacros(instrument: object): Record<string, WorkletInstrumentMacro>;
export function sampleNesApuRow(
	instrument: object,
	tick: number,
	releaseTick?: number
): Record<string, unknown>;

export function resolveSaaMixerMacros(instrument: object): Record<string, WorkletInstrumentMacro>;
export function sampleSaaMixerRow(
	instrument: object,
	tick: number,
	releaseTick?: number
): Record<string, unknown>;
