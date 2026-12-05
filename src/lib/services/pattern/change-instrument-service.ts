import type { GenericPattern, GenericRow } from '../../models/song/generic';
import { MAX_INSTRUMENT_ID_NUM } from '../../utils/instrument-id';

const NON_PITCH_NOTES = new Set(['---', 'OFF', 'R--', '===']);

export interface InstrumentChangeRange {
	channelIndexes: readonly number[];
	minRow: number;
	maxRow: number;
	instrument: number;
}

function instrumentValue(row: GenericRow): number {
	const value = row.instrument;
	return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function hasPitch(row: GenericRow): boolean {
	const note = row.note;
	return typeof note === 'string' && note.length > 0 && !NON_PITCH_NOTES.has(note);
}

export function rowAcceptsInstrumentChange(row: GenericRow): boolean {
	return instrumentValue(row) > 0 || hasPitch(row);
}

export function applyInstrumentChange(
	pattern: GenericPattern,
	range: InstrumentChangeRange
): boolean {
	const instrument = Math.max(
		0,
		Math.min(MAX_INSTRUMENT_ID_NUM, Math.trunc(range.instrument) || 0)
	);
	let changed = false;

	for (const channelIndex of range.channelIndexes) {
		const channel = pattern.channels[channelIndex];
		if (!channel) continue;
		const start = Math.max(0, range.minRow);
		const end = Math.min(channel.rows.length - 1, range.maxRow);
		for (let rowIndex = start; rowIndex <= end; rowIndex++) {
			const row = channel.rows[rowIndex];
			if (!row || !rowAcceptsInstrumentChange(row)) continue;
			if (instrumentValue(row) === instrument) continue;
			row.instrument = instrument;
			changed = true;
		}
	}

	return changed;
}
