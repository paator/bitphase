import type { Table } from '../../models/project';
import type { Instrument } from '../../models/song';
import { instrumentIdLabel } from '../../utils/instrument-id';
import { tableIdToDisplayChar } from '../../utils/table-id';

export function tableTerm(pt3Mode: boolean): string {
	return pt3Mode ? 'Ornament' : 'Table';
}

export function defaultTableName(id: number, pt3Mode: boolean): string {
	return `${tableTerm(pt3Mode)} ${tableIdToDisplayChar(id)}`;
}

export function defaultInstrumentName(id: string, pt3Mode: boolean): string {
	return `Instrument ${instrumentIdLabel(id, pt3Mode)}`;
}

export function renameDefaultItems(
	{ instruments, tables }: { instruments: readonly Instrument[]; tables: readonly Table[] },
	pt3Mode: boolean
): void {
	for (const table of tables) {
		if (table.name === defaultTableName(table.id, !pt3Mode)) {
			table.name = defaultTableName(table.id, pt3Mode);
		}
	}
	for (const instrument of instruments) {
		if (instrument.name === defaultInstrumentName(instrument.id, !pt3Mode)) {
			instrument.name = defaultInstrumentName(instrument.id, pt3Mode);
		}
	}
}
