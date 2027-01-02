import type { TapeChunk } from '@/lib/services/file/tap/zx-program';
import type { RegisterWrite } from '@/lib/services/file/tap/tsfm/ym2203-frame';

const PLAYER_ORIGIN = 0x8000;
const STREAM_STARTS = 0x8189;
const STREAMS_PER_CHIP = 8;
const MUSIC_PAGES = [0, 1, 3, 4, 6, 7];
const ENVELOPE = [0x50, 0x60, 0x70, 0x80];
const LEVEL = [0x30, 0x40, 0x90];
const PITCH = [0xa4, 0xa0, 0xb0, 0xb4];
const TIMER = [0x25, 0x24, 0x27, 0x22];
const EXTENDED_PITCH = [0xad, 0xa9, 0xac, 0xa8, 0xae, 0xaa];

interface Location {
	page: number;
	address: number;
}

type Emit = (register: number, value: number) => void;
type Parser = (stream: TsfmStreamReader, code: number, emit: Emit) => boolean;

class TapeMemory {
	private readonly pages = new Map<number, Uint8Array>();

	constructor(chunks: readonly TapeChunk[]) {
		const player = chunks.find(({ address }) => address === PLAYER_ORIGIN)!;
		for (const page of MUSIC_PAGES) {
			const memory = new Uint8Array(0x10000);
			memory.set(player.data, PLAYER_ORIGIN);
			const music = chunks.find((chunk) => chunk.page === page);
			if (music) memory.set(music.data, music.address);
			this.pages.set(page, memory);
		}
	}

	read(page: number, address: number): number {
		return this.pages.get(page)![address]!;
	}

	location(address: number): Location {
		const [page, low, high] = [0, 1, 2].map((offset) => this.read(0, address + offset));
		return { page: page!, address: low! | (high! << 8) };
	}
}

class TsfmStreamReader {
	private readonly calls: { pointer: number; framesLeft: number }[] = [];
	private framesLeft = Infinity;
	private delay = 1;
	private reload = 1;
	private stopped = false;
	private page: number;
	private pointer: number;

	constructor(
		private readonly memory: TapeMemory,
		start: Location,
		private readonly parse: Parser
	) {
		this.page = start.page;
		this.pointer = start.address;
	}

	next(): number {
		return this.memory.read(this.page, this.pointer++);
	}

	operands(mask: number, registers: readonly number[], emit: Emit): void {
		registers.forEach((register, bit) => {
			if (mask & (1 << bit)) emit(register, this.next());
		});
	}

	playFrame(emit: Emit): void {
		if (this.stopped || --this.delay > 0) return;
		let isOpen = true;
		while (isOpen) {
			const start = this.pointer;
			const code = this.next();
			if (code === 0xff) break;
			if (code === 0xfe) {
				const page = this.next();
				const address = this.next() | (this.next() << 8);
				this.stopped = address === 0;
				if (this.stopped) return;
				Object.assign(this, { page, pointer: address });
			} else if (code >> 4 === 0xe) {
				const distance = ((code & 15) << 8) | this.next();
				const framesLeft = this.next();
				this.calls.push({ pointer: this.pointer, framesLeft: this.framesLeft });
				this.framesLeft = framesLeft;
				this.pointer = start - distance;
			} else if (code >> 4 === 0xc) this.reload = (code & 15) + 1;
			else if (code >> 4 === 0xd) this.reload = ((code & 15) << 8) | this.next();
			else if (code === 0xf8) this.reload = this.next() | (this.next() << 8);
			else isOpen = !this.parse(this, code, emit);
		}
		this.delay = this.reload;
		while (--this.framesLeft === 0) Object.assign(this, this.calls.pop());
	}
}

const parseControl: Parser = (stream, code, emit) => {
	if (code & 0x80) stream.operands(code, TIMER, emit);
	else stream.operands(code, EXTENDED_PITCH, emit);
	return Boolean(code & (code & 0x80 ? 0x10 : 0x40));
};

const fmParser =
	(voice: number): Parser =>
	(stream, code, emit) => {
		const operator = ((code >> 4) & 3) * 4 + voice;
		const shifted = (registers: readonly number[], offset: number) =>
			registers.map((register) => register + offset);
		if (code < 0x40) {
			stream.operands(code, shifted(ENVELOPE, operator), emit);
			return false;
		}
		if (code < 0x80) {
			stream.operands(code, shifted(LEVEL, operator), emit);
			return Boolean(code & 8);
		}
		if (code < 0xa0) stream.operands(code, shifted(PITCH, voice), emit);
		else emit(0x28, ((code & 15) << 4) | voice);
		return Boolean(code & 0x10);
	};

const toneParser =
	(voice: number): Parser =>
	(stream, code, emit) => {
		if (code < 0x80) {
			emit(8 + voice, code & 0x1f);
			if (code & 0x20) emit(voice * 2, stream.next());
			return Boolean(code & 0x40);
		}
		if (code < 0xc0) {
			emit(voice * 2 + 1, code & 15);
			if (code & 0x10) emit(voice * 2, stream.next());
			return Boolean(code & 0x20);
		}
		for (const bit of [0, 3]) emit(0x100 + voice + bit, (code >> (bit ? 1 : 0)) & 1);
		return Boolean(code & 4);
	};

const parseEnvelope: Parser = (stream, code, emit) => {
	if (code < 0x80) {
		emit(6, code & 0x1f);
		return Boolean(code & 0x40);
	}
	if (code < 0xc0) {
		emit(13, code & 15);
		return Boolean(code & 0x20);
	}
	stream.operands(code, [11, 12], emit);
	return Boolean(code & 4);
};

const CHIP_PARSERS = [
	parseControl,
	...[0, 1, 2].map(fmParser),
	...[0, 1, 2].map(toneParser),
	parseEnvelope
];

export class TsfmTape {
	private readonly streams: TsfmStreamReader[];

	constructor(chunks: readonly TapeChunk[]) {
		const memory = new TapeMemory(chunks);
		this.streams = Array.from(
			{ length: STREAMS_PER_CHIP * 2 },
			(_, index) =>
				new TsfmStreamReader(
					memory,
					memory.location(STREAM_STARTS + index * 3),
					CHIP_PARSERS[index % STREAMS_PER_CHIP]!
				)
		);
	}

	playFrame(chip: number): RegisterWrite[] {
		const writes: RegisterWrite[] = [];
		const first = chip * STREAMS_PER_CHIP;
		for (const stream of this.streams.slice(first, first + STREAMS_PER_CHIP)) {
			stream.playFrame((register, value) => writes.push({ register, value }));
		}
		return writes;
	}
}
