import { beforeEach, describe, expect, it } from 'vitest';
import { AY_CHIP_SCHEMA, AY_PT3_PATTERN_SCHEMA } from '@/lib/chips/ay/schema';
import { joinPt3Banks, splitPt3Banks } from '@/lib/chips/ay/pt3-banks';
import { Table } from '@/lib/models/project';
import { Instrument, Pattern } from '@/lib/models/song';
import { FileExportService } from '@/lib/services/file/project/file-export';
import { FileImportService } from '@/lib/services/file/project/file-import';
import { projectStore } from '@/lib/stores/project.svelte';
import { undoRedoStore } from '@/lib/stores/undo-redo.svelte';
import { numberToInstrumentId } from '@/lib/utils/instrument-id';
import { itemsForSong } from '@/lib/utils/song-bank';
import { makeTurboSoundProject } from '../../../helpers/turbosound-project';

function instrument(slot: number, volume: number): Instrument {
	const created = new Instrument(numberToInstrumentId(slot), '', 'ay');
	created.macros = { volume: { values: [volume], loop: 0 } };
	return created;
}

function song(rows: { instrument?: number; table?: number }[]): Pattern[] {
	const pattern = new Pattern(0, rows.length, AY_CHIP_SCHEMA);
	rows.forEach((row, index) => Object.assign(pattern.channels[0]!.rows[index]!, row));
	return [pattern];
}

const slots = (songs: Pattern[][], field: 'instrument' | 'table') =>
	songs.map(([pattern]) => pattern!.channels[0]!.rows.map((row) => row[field]));
const volumes = (instruments: Instrument[], songIndex?: number) =>
	itemsForSong(instruments, songIndex).map(({ id, macros }) => [id, macros?.volume?.values[0]]);

describe('PT3 instrument and ornament banks', () => {
	it('gives stacked numbers from older files back to each AY', () => {
		const songs = [
			song([{ instrument: 1, table: 1 }]),
			song([{ instrument: 32, table: 16 }, { instrument: 62 }]),
			song([{ instrument: 93, table: 31 }])
		];
		const banks = splitPt3Banks(
			{
				instruments: [
					instrument(1, 1),
					instrument(32, 2),
					instrument(62, 3),
					instrument(93, 4)
				],
				tables: [new Table(0, [1], 0), new Table(15, [2], 0), new Table(30, [3], 0)]
			},
			songs
		)!;
		expect(slots(songs, 'instrument')).toEqual([[1], [1, 31], [31]]);
		expect(slots(songs, 'table').map(([first]) => first)).toEqual([1, 1, 1]);
		expect(volumes(banks.instruments, 1)).toEqual([
			['01', 2],
			['0V', 3]
		]);
		expect(volumes(banks.instruments, 2)).toEqual([['0V', 4]]);
		expect(itemsForSong(banks.tables, 2).map(({ id, rows }) => [id, rows])).toEqual([[0, [3]]]);
	});

	it('copies an instrument that both AYs use, and joins the copies again', () => {
		const songs = [song([{ instrument: 2 }]), song([{ instrument: 2 }])];
		const shared = { instruments: [instrument(1, 5), instrument(2, 7)], tables: [] };
		const banks = splitPt3Banks(shared, songs)!;
		expect(volumes(banks.instruments, 0)).toEqual([
			['01', 5],
			['02', 7]
		]);
		expect(volumes(banks.instruments, 1)).toEqual([['02', 7]]);
		const joined = joinPt3Banks(banks, songs)!;
		expect(volumes(joined.instruments)).toEqual([
			['01', 5],
			['02', 7]
		]);
		expect(joined.instruments.every(({ songIndex }) => songIndex === undefined)).toBe(true);
	});

	it('renumbers different instruments that share a number when joining', () => {
		const songs = [song([{ instrument: 1 }]), song([{ instrument: 1 }])];
		const banks = {
			instruments: [
				Object.assign(instrument(1, 3), { songIndex: 0 }),
				Object.assign(instrument(1, 9), { songIndex: 1 })
			],
			tables: []
		};
		const joined = joinPt3Banks(banks, songs)!;
		expect(slots(songs, 'instrument')).toEqual([[1], [2]]);
		expect(volumes(joined.instruments)).toEqual([
			['01', 3],
			['02', 9]
		]);
	});

	it('refuses to split when one AY uses more than 31 instruments', () => {
		const used = Array.from({ length: 32 }, (_, index) => ({ instrument: index + 1 }));
		const instruments = used.map(({ instrument: slot }) => instrument(slot, 1));
		expect(splitPt3Banks({ instruments, tables: [] }, [song(used), song([{}])])).toBeNull();
	});

	it('shows instruments as one symbol in PT3 patterns', () => {
		expect(AY_PT3_PATTERN_SCHEMA.fields.instrument.length).toBe(1);
		expect(AY_CHIP_SCHEMA.fields.instrument.length).toBe(2);
	});
});

describe('projectStore song banks', () => {
	beforeEach(() => projectStore.applyProject(makeTurboSoundProject()));

	it('edits only the instruments and tables of the active AY', () => {
		projectStore.activeSongIndex = 1;
		projectStore.bankInstruments = [...projectStore.bankInstruments, instrument(2, 4)];
		projectStore.bankTables = [new Table(0, [7], 0)];
		expect(volumes(projectStore.instruments, 0).map(([id]) => id)).toEqual(['01']);
		expect(volumes(projectStore.instruments, 1).map(([id]) => id)).toEqual(['01', '02']);
		projectStore.activeSongIndex = 0;
		expect(projectStore.bankInstruments).toHaveLength(1);
		expect(projectStore.bankTables[0]!.rows).toEqual([]);
	});

	it('saves and reopens the separate banks', async () => {
		projectStore.activeSongIndex = 1;
		projectStore.bankInstruments = [instrument(5, 4)];
		projectStore.bankTables = [new Table(3, [7], 0)];
		const saved = FileExportService.serializeProject(projectStore.getCurrentProject());
		const reopened = await FileImportService.reconstructFromJsonAsync(saved);
		projectStore.applyProject(reopened);
		projectStore.activeSongIndex = 1;
		expect(volumes(projectStore.bankInstruments)).toEqual([['05', 4]]);
		expect(projectStore.bankTables.map(({ id }) => id)).toEqual([3]);
	});

	it('calls tables ornaments only in PT3 mode and keeps custom names', () => {
		projectStore.activeSongIndex = 0;
		projectStore.bankTables = [
			new Table(0, [1], 0, 'Ornament 1'),
			new Table(1, [2], 0, 'Chord')
		];
		expect(projectStore.setPt3Mode(false)).toBe(true);
		expect(projectStore.tables.slice(0, 2).map(({ name }) => name)).toEqual([
			'Table 1',
			'Chord'
		]);
		expect(projectStore.setPt3Mode(true)).toBe(true);
		expect(projectStore.bankTables.map(({ name }) => name).slice(0, 2)).toEqual([
			'Ornament 1',
			'Chord'
		]);
		expect(projectStore.bankInstruments[0]!.name).toBe('Lead');
	});

	it('names each AY, and saves the names', async () => {
		projectStore.setSongInfo(0, 'title', 'First');
		expect(projectStore.songInfo(1).title).toBe('First');
		projectStore.setSongInfo(1, 'title', 'Second');
		projectStore.setSongInfo(1, 'author', 'Someone');
		const saved = FileExportService.serializeProject(projectStore.getCurrentProject());
		projectStore.applyProject(await FileImportService.reconstructFromJsonAsync(saved));
		expect(projectStore.songInfo(0)).toEqual({ title: 'First', author: '' });
		expect(projectStore.songInfo(1)).toEqual({ title: 'Second', author: 'Someone' });
		expect(projectStore.cloneForHistory(projectStore.songs)[1]!.title).toBe('Second');
	});

	it('joins the banks when PT3 mode turns off, and undo splits them again', () => {
		projectStore.activeSongIndex = 0;
		const before = volumes(projectStore.instruments);
		expect(projectStore.setPt3Mode(false)).toBe(true);
		expect(projectStore.hasSongBanks).toBe(false);
		expect(projectStore.instruments.map(({ id }) => id)).toEqual(['01']);
		undoRedoStore.undo();
		expect(projectStore.hasSongBanks).toBe(true);
		expect(volumes(projectStore.instruments)).toEqual(before);
	});
});
