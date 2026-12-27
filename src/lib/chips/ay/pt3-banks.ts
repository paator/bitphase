import { Table } from '../../models/project';
import { Instrument, type Pattern } from '../../models/song';
import { cloneInstrument } from '../../services/instrument/instrument-copy';
import { resolveInstrumentChipType } from '../../services/instrument/instrument-filter';
import {
	MAX_INSTRUMENT_ID_NUM,
	instrumentIdToNumber,
	numberToInstrumentId
} from '../../utils/instrument-id';
import { defaultInstrumentName, defaultTableName } from './pt3-names';
import { hasSongBanks, type SongBankItem } from '../../utils/song-bank';
import { MAX_TABLE_ID } from '../../utils/table-id';

export const PT3_INSTRUMENT_SLOTS = 31;
export const PT3_TABLE_SLOTS = 15;

/** The highest number that a pattern field of a PT3 song accepts, if it names an item. */
export const PT3_FIELD_SLOTS: Record<string, number | undefined> = {
	instrument: PT3_INSTRUMENT_SLOTS,
	table: PT3_TABLE_SLOTS
};

export interface Pt3Banks {
	instruments: Instrument[];
	tables: Table[];
}

type SlotField = 'instrument' | 'table';
type SlotMap = Map<number, number>;

interface SlotKind<T extends SongBankItem> {
	field: SlotField;
	slots: number;
	sharedSlots: number;
	slotOf(item: T): number;
	moveTo(item: T, slot: number, songIndex: number | undefined): T;
	contentOf(item: T): string;
	createDefault(): T;
}

interface SlotPlan<T> {
	items: T[];
	moves: SlotMap[];
}

const INSTRUMENTS: SlotKind<Instrument> = {
	field: 'instrument',
	slots: PT3_INSTRUMENT_SLOTS,
	sharedSlots: MAX_INSTRUMENT_ID_NUM,
	slotOf: ({ id }) => instrumentIdToNumber(id),
	moveTo: (item, slot, songIndex) => {
		const id = numberToInstrumentId(slot);
		const isDefaultName = [true, false].some(
			(pt3Mode) => item.name === defaultInstrumentName(item.id, pt3Mode)
		);
		const name = isDefaultName ? defaultInstrumentName(id, songIndex !== undefined) : item.name;
		return Object.assign(cloneInstrument(item, { id, name }), { songIndex });
	},
	contentOf: (item) =>
		JSON.stringify({ ...item, id: undefined, name: undefined, songIndex: undefined }),
	createDefault: () => new Instrument('01', 'Instrument 01', 'ay')
};

const TABLES: SlotKind<Table> = {
	field: 'table',
	slots: PT3_TABLE_SLOTS,
	sharedSlots: MAX_TABLE_ID + 1,
	slotOf: ({ id }) => id + 1,
	moveTo: (item, slot, songIndex) => {
		const isDefaultName = [true, false].some(
			(pt3Mode) => item.name === defaultTableName(item.id, pt3Mode)
		);
		const name = isDefaultName
			? defaultTableName(slot - 1, songIndex !== undefined)
			: item.name;
		return Object.assign(new Table(slot - 1, [...item.rows], item.loop, name, item.additive), {
			songIndex
		});
	},
	contentOf: ({ rows, loop, additive }) => JSON.stringify([rows, loop, additive]),
	createDefault: () => new Table(0, [], 0, 'Table 1')
};

function usedSlots(patterns: readonly Pattern[], field: SlotField): Set<number> {
	return new Set(
		patterns.flatMap(({ channels }) =>
			channels.flatMap(({ rows }) =>
				rows.map((row) => Number(row[field] ?? 0)).filter((slot) => slot > 0)
			)
		)
	);
}

function freeSlot(taken: { has(slot: number): boolean }, limit: number): number | undefined {
	for (let slot = 1; slot <= limit; slot++) if (!taken.has(slot)) return slot;
	return undefined;
}

function planSplit<T extends SongBankItem>(
	kind: SlotKind<T>,
	items: readonly T[],
	songs: readonly (readonly Pattern[])[]
): SlotPlan<T> | null {
	const bySlot = new Map(items.map((item) => [kind.slotOf(item), item]));
	const used = songs.map((patterns) => usedSlots(patterns, kind.field));
	const banks = songs.map(() => new Map<number, T>());
	const moves: SlotMap[] = songs.map(() => new Map());
	const homeSong = (slot: number) => Math.floor((slot - 1) / kind.slots);
	const homeSlot = (slot: number) => ((slot - 1) % kind.slots) + 1;

	const place = (item: T, songIndex: number): number | undefined => {
		const bank = banks[songIndex];
		const wanted = homeSlot(kind.slotOf(item));
		const slot = bank.has(wanted) ? freeSlot(bank, kind.slots) : wanted;
		if (slot !== undefined) bank.set(slot, kind.moveTo(item, slot, songIndex));
		return slot;
	};

	for (const songIndex of songs.keys()) {
		const slots = [...used[songIndex]].filter((slot) => bySlot.has(slot));
		const isHome = (slot: number) => homeSong(slot) === songIndex;
		for (const slot of [
			...slots.filter(isHome),
			...slots.filter((value) => !isHome(value)).sort((left, right) => left - right)
		]) {
			const moved = place(bySlot.get(slot)!, songIndex);
			if (moved === undefined) return null;
			moves[songIndex].set(slot, moved);
		}
	}
	for (const [slot, item] of bySlot) {
		if (used.some((slots) => slots.has(slot))) continue;
		const home = Math.min(homeSong(slot), songs.length - 1);
		const candidates = [home, ...songs.keys()];
		if (!candidates.some((songIndex) => place(item, songIndex) !== undefined)) return null;
	}
	for (const [songIndex, bank] of banks.entries()) {
		if (bank.size === 0) bank.set(1, kind.moveTo(kind.createDefault(), 1, songIndex));
	}
	return {
		items: banks.flatMap((bank) =>
			[...bank].sort(([left], [right]) => left - right).map(([, item]) => item)
		),
		moves
	};
}

function planJoin<T extends SongBankItem>(
	kind: SlotKind<T>,
	items: readonly T[],
	songs: readonly (readonly Pattern[])[],
	keepsUnused: boolean
): SlotPlan<T> | null {
	const used = songs.map((patterns) => usedSlots(patterns, kind.field));
	const joined = new Map<number, T>();
	const contents = new Map<string, number>();
	const moves: SlotMap[] = songs.map(() => new Map());
	for (const songIndex of songs.keys()) {
		const bank = items
			.filter((item) => (item.songIndex ?? 0) === songIndex)
			.filter((item) => keepsUnused || used[songIndex].has(kind.slotOf(item)));
		for (const item of bank) {
			const slot = kind.slotOf(item);
			const content = kind.contentOf(item);
			let target = songIndex === 0 ? slot : contents.get(content);
			if (target === undefined) {
				target = joined.has(slot) ? freeSlot(joined, kind.sharedSlots) : slot;
			}
			if (target === undefined) return null;
			if (!joined.has(target)) joined.set(target, kind.moveTo(item, target, undefined));
			if (!contents.has(content)) contents.set(content, target);
			moves[songIndex].set(slot, target);
		}
	}
	if (joined.size === 0) joined.set(1, kind.moveTo(kind.createDefault(), 1, undefined));
	return {
		items: [...joined].sort(([left], [right]) => left - right).map(([, item]) => item),
		moves
	};
}

function moveRows(
	songs: readonly (readonly Pattern[])[],
	field: SlotField,
	moves: readonly SlotMap[]
): void {
	for (const [songIndex, patterns] of songs.entries()) {
		for (const row of patterns.flatMap(({ channels }) =>
			channels.flatMap(({ rows }) => rows)
		)) {
			const moved = moves[songIndex].get(Number(row[field] ?? 0));
			if (moved !== undefined) row[field] = moved;
		}
	}
}

export function hasPt3Banks({ instruments, tables }: Pt3Banks): boolean {
	return hasSongBanks(instruments) || hasSongBanks(tables);
}

function planBankSplit({ instruments, tables }: Pt3Banks, songs: readonly (readonly Pattern[])[]) {
	const ayInstruments = instruments.filter((item) => resolveInstrumentChipType(item) === 'ay');
	const instrumentPlan = planSplit(INSTRUMENTS, ayInstruments, songs);
	const tablePlan = planSplit(TABLES, tables, songs);
	return instrumentPlan && tablePlan ? { instrumentPlan, tablePlan } : null;
}

export function canSplitPt3Banks(
	shared: Pt3Banks,
	songs: readonly (readonly Pattern[])[]
): boolean {
	return hasPt3Banks(shared) || planBankSplit(shared, songs) !== null;
}

export function splitPt3Banks(
	shared: Pt3Banks,
	songs: readonly (readonly Pattern[])[]
): Pt3Banks | null {
	const plan = planBankSplit(shared, songs);
	if (!plan) return null;
	moveRows(songs, 'instrument', plan.instrumentPlan.moves);
	moveRows(songs, 'table', plan.tablePlan.moves);
	return { instruments: plan.instrumentPlan.items, tables: plan.tablePlan.items };
}

function planBankJoin({ instruments, tables }: Pt3Banks, songs: readonly (readonly Pattern[])[]) {
	const instrumentPlan = planJoin(INSTRUMENTS, instruments, songs, true);
	const tablePlan =
		planJoin(TABLES, tables, songs, true) ?? planJoin(TABLES, tables, songs, false);
	return instrumentPlan && tablePlan ? { instrumentPlan, tablePlan } : null;
}

export function canJoinPt3Banks(banks: Pt3Banks, songs: readonly (readonly Pattern[])[]): boolean {
	return planBankJoin(banks, songs) !== null;
}

export function joinPt3Banks(
	banks: Pt3Banks,
	songs: readonly (readonly Pattern[])[]
): Pt3Banks | null {
	const plan = planBankJoin(banks, songs);
	if (!plan) return null;
	moveRows(songs, 'instrument', plan.instrumentPlan.moves);
	moveRows(songs, 'table', plan.tablePlan.moves);
	return { instruments: plan.instrumentPlan.items, tables: plan.tablePlan.items };
}

export function fillEmptyPt3Banks(banks: Pt3Banks, songCount: number): Pt3Banks {
	const fill = <T extends SongBankItem>(kind: SlotKind<T>, items: readonly T[]): T[] => [
		...items,
		...Array.from({ length: songCount }, (_, songIndex) => songIndex)
			.filter((songIndex) => !items.some((item) => item.songIndex === songIndex))
			.map((songIndex) => kind.moveTo(kind.createDefault(), 1, songIndex))
	];
	return {
		instruments: fill(INSTRUMENTS, banks.instruments),
		tables: fill(TABLES, banks.tables)
	};
}
