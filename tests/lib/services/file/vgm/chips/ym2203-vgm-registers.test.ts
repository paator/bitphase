import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { OPN_CLOCK_OPTIONS } from '@/lib/chips/opn/schema';
import { loadOpnRuntimeModules, type OpnRuntimeModules } from '@/lib/chips/opn/runtime';
import type { Instrument, Song } from '@/lib/models/song';
import type { PsgExportModules } from '@/lib/services/file/ay/psg-export';
import {
	VGM_DUAL_CHIP_CLOCK_BIT,
	VGM_HEADER_SIZE,
	VGM_SAMPLE_RATE
} from '@/lib/services/file/vgm/vgm-encoder';
import { generateVgmBuffer } from '@/lib/services/file/vgm/vgm-export';
import { VirtualChannelService } from '@/lib/services/pattern/virtual-channel-service';
import { makeOpnInstrument } from '../../../../../helpers/opn-project';
import {
	addSong,
	makeYm2203Project,
	makeYm2203Songs,
	playNote,
	SSG_CHANNEL
} from '../../../../../helpers/ym2203-project';

const CLOCK_OFFSET = 0x44;
const AY_CLOCK_OFFSET = 0x74;
const FIRST_YM2203 = 0x55;
const SECOND_YM2203 = 0xa5;
const AY = 0xa0;
const WAIT = 0x61;
const WAIT_735 = 0x62;
const WAIT_882 = 0x63;
const END = 0x66;
const PRESCALER = 0x2d;
const KEY = 0x28;
const CLOCK_DIVIDER = 72;
const SAMPLES_PER_FRAME = 882;
const FM3 = 2;

type Write = { command: number; register: number; value: number };

const load = <T>(file: string): Promise<T> => import(path.join(process.cwd(), 'public', file));

let modules: { opn: OpnRuntimeModules; ay: PsgExportModules };

beforeAll(async () => {
	const loadDefault = async (file: string) => (await load<{ default: unknown }>(file)).default;
	modules = {
		opn: await loadOpnRuntimeModules(load),
		ay: {
			AyumiState: await loadDefault('ay/ayumi-state.js'),
			TrackerPatternProcessor: await loadDefault('tracker/tracker-pattern-processor.js'),
			AYAudioDriver: await loadDefault('ay/ay-audio-driver.js'),
			AYChipRegisterState: await loadDefault('ay/ay-chip-register-state.js'),
			VirtualChannelMixer: await loadDefault('ay/virtual-channel-mixer.js')
		} as unknown as PsgExportModules
	};
});

async function exportVgm(songs: Song[], voices?: Instrument[]): Promise<DataView> {
	const project = makeYm2203Project(songs, voices);
	return new DataView(await generateVgmBuffer(project, { modules }));
}

function addColumns(song: Song, columnRoles: string[]): void {
	for (const role of columnRoles) {
		const change = VirtualChannelService.addVirtualChannel(song, FM3, song.patterns)!;
		song.virtualChannelMap = change.updatedMap;
		song.patterns = change.updatedPatterns;
		const column = song.virtualChannelMap[FM3]! - 1;
		const roles = song.virtualChannelRoles[FM3] ?? {};
		song.virtualChannelRoles = { [FM3]: { ...roles, [column]: role } };
	}
}

function firstFrame(view: DataView): Write[] {
	const writes: Write[] = [];
	for (let at = VGM_HEADER_SIZE; view.getUint8(at) !== WAIT; at += 3) {
		writes.push({
			command: view.getUint8(at),
			register: view.getUint8(at + 1),
			value: view.getUint8(at + 2)
		});
	}
	return writes;
}

function keyWrites(view: DataView): { sample: number; value: number }[] {
	const keys: { sample: number; value: number }[] = [];
	let sample = 0;
	for (let at = VGM_HEADER_SIZE; view.getUint8(at) !== END; ) {
		const command = view.getUint8(at);
		if (command === WAIT_735 || command === WAIT_882) {
			sample += command === WAIT_735 ? 735 : 882;
			at += 1;
			continue;
		}
		if (command === WAIT) sample += view.getUint16(at + 1, true);
		else if (view.getUint8(at + 1) === KEY) keys.push({ sample, value: view.getUint8(at + 2) });
		at += 3;
	}
	return keys;
}

const registersOf = (writes: Write[], chip: number) =>
	new Map(
		writes
			.filter(({ command }) => command === chip)
			.map(({ register, value }) => [register, value])
	);

function expectCsmAtA4(registers: Map<number, number>): void {
	const period = 1024 - ((registers.get(0x24)! << 2) | registers.get(0x25)!);
	expect(Math.abs(period - 3_500_000 / CLOCK_DIVIDER / 440)).toBeLessThan(1);
}

describe('YM2203 vgm export', () => {
	it('writes the FM and the SSG to one chip, in tune', async () => {
		const songs = await makeYm2203Songs();
		playNote(songs[0]!);
		playNote(songs[0]!, SSG_CHANNEL, 2);
		const view = await exportVgm(songs);
		expect(view.getUint32(CLOCK_OFFSET, true)).toBe(3_500_000);
		expect(view.getUint32(AY_CLOCK_OFFSET, true)).toBe(0);

		const writes = firstFrame(view);
		expect(new Set(writes.map(({ command }) => command))).toEqual(new Set([FIRST_YM2203]));
		expect(writes[0]).toMatchObject({ register: PRESCALER });

		const registers = registersOf(writes, FIRST_YM2203);
		const period = registers.get(0)! | (registers.get(1)! << 8);
		const high = registers.get(0xa4)!;
		const fnum = registers.get(0xa0)! | ((high & 7) << 8);
		const fmFrequency = (fnum * 3_500_000) / 72 / 2 ** (21 - (high >> 3));
		expect(Math.abs(1200 * Math.log2(3_500_000 / 32 / period / 440))).toBeLessThan(5);
		expect(Math.abs(1200 * Math.log2(fmFrequency / 440))).toBeLessThan(5);
		expect(registers.get(0x28)).toBe(0xf0);
	});

	it('writes extended channel 3 and CSM as the registers of the chip', async () => {
		const songs = await makeYm2203Songs();
		const song = songs[0]!;
		addColumns(song, ['operator2', 'csm']);
		for (const column of [0, 1, 2]) playNote(song, FM3 + column);

		const registers = registersOf(firstFrame(await exportVgm(songs)), FIRST_YM2203);
		expectCsmAtA4(registers);
		expect(registers.get(0x27)).toBe(0x81);
		expect(registers.get(0xaa)).toBe(registers.get(0xa2));
		expect(registers.has(0x28)).toBe(false);
	});

	it('keeps the CSM rate when its instrument locks a low pitch block', async () => {
		const songs = await makeYm2203Songs();
		addColumns(songs[0]!, ['csm']);
		for (const column of [0, 1]) playNote(songs[0]!, FM3 + column);
		const view = await exportVgm(songs, [makeOpnInstrument({ block: 0 })]);

		const registers = registersOf(firstFrame(view), FIRST_YM2203);
		expect(registers.get(0xa6)! >> 3).toBe(0);
		expectCsmAtA4(registers);
	});

	it('locks the pitch block of each operator column by its own instrument', async () => {
		const songs = await makeYm2203Songs();
		const song = songs[0]!;
		addColumns(song, ['operator2']);
		playNote(song, FM3);
		playNote(song, FM3 + 1, 3);
		const voices = [makeOpnInstrument({ block: 6 }), makeOpnInstrument({ block: 5 }, '03')];

		const registers = registersOf(firstFrame(await exportVgm(songs, voices)), FIRST_YM2203);
		const blockAt = (register: number) => registers.get(register)! >> 3;
		expect([0xa6, 0xad, 0xac, 0xae].map(blockAt)).toEqual([6, 6, 6, 5]);
	});

	it.each(OPN_CLOCK_OPTIONS)(
		'restarts a note one chip clock after releasing the last one at $label',
		async ({ value: clock }) => {
			const songs = await makeYm2203Songs();
			const song = songs[0]!;
			song.parts![0]!.chipFrequency = clock;
			playNote(song);
			const { rows } = song.patterns[0]!.channels[0]!;
			Object.assign(rows[2]!, { note: rows[0]!.note, instrument: rows[0]!.instrument });

			const view = await exportVgm(songs);
			expect(view.getUint32(CLOCK_OFFSET, true)).toBe(clock);
			const [first, release, restart] = keyWrites(view);
			expect(first).toEqual({ sample: 0, value: 0xf0 });
			expect(release).toEqual({ sample: 2 * SAMPLES_PER_FRAME, value: 0 });
			expect(restart!.value).toBe(0xf0);
			const gap = restart!.sample - release!.sample;
			const chipClocks = (gap * clock) / CLOCK_DIVIDER / VGM_SAMPLE_RATE;
			expect(chipClocks).toBeGreaterThanOrEqual(1);
			expect(gap).toBeLessThanOrEqual(2);
		}
	);

	it('writes two YM2203s as one dual chip', async () => {
		const songs = await makeYm2203Songs(2);
		playNote(songs[0]!, SSG_CHANNEL, 2);
		playNote(songs[1]!);
		const view = await exportVgm(songs);
		expect(view.getUint32(CLOCK_OFFSET, true)).toBe(3_500_000 | VGM_DUAL_CHIP_CLOCK_BIT);

		const writes = firstFrame(view);
		for (const chip of [FIRST_YM2203, SECOND_YM2203]) {
			expect(writes.find(({ command }) => command === chip)!.register).toBe(PRESCALER);
		}
		expect(registersOf(writes, FIRST_YM2203).get(8)).toBe(15);
		expect(registersOf(writes, FIRST_YM2203).has(0x28)).toBe(false);
		expect(registersOf(writes, SECOND_YM2203).get(8)).toBe(0);
		expect(registersOf(writes, SECOND_YM2203).get(0x28)).toBe(0xf0);
	});

	it('keeps a standalone AY beside a YM2203 as its own chip', async () => {
		const songs = await addSong('ay', await makeYm2203Songs());
		playNote(songs[1]!, 0, 2);
		const view = await exportVgm(songs);
		expect(view.getUint32(AY_CLOCK_OFFSET, true)).toBe(songs[1]!.chipFrequency);
		const writes = firstFrame(view);
		expect(registersOf(writes, AY).get(8)).toBe(15);
		expect(registersOf(writes, FIRST_YM2203).get(8)).toBe(0);
	});
});
