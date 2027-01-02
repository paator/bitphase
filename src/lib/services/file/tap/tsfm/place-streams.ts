import type { TapeChunk } from '../zx-program';
import { compressRecords } from './compress-records';
import type { TsfmStream } from './encode-streams';
import { JUMP_BYTES, jumpBytes, STOPPED, type StreamLocation } from './stream-command';

const PAGE_WINDOW = 0xc000;
const PAGE_BYTES = 0x4000;
const MUSIC_PAGES = [0, 1, 3, 4, 6, 7] as const;

export interface PlacedStreams {
	starts: StreamLocation[];
	resident: Uint8Array;
	pages: TapeChunk[];
}

class MemoryRegion {
	private readonly bytes: number[] = [];

	constructor(
		readonly page: number,
		readonly address: number,
		private readonly capacity: number
	) {}

	get data(): Uint8Array {
		return Uint8Array.from(this.bytes);
	}

	get size(): number {
		return this.bytes.length;
	}

	get free(): number {
		return this.capacity - this.size;
	}

	get end(): StreamLocation {
		return { page: this.page, address: this.address + this.size };
	}

	add(bytes: readonly number[]): void {
		this.bytes.push(...bytes);
	}
}

class StreamMemory {
	private readonly regions: MemoryRegion[];

	constructor(private readonly residentAddress: number) {
		this.regions = [new MemoryRegion(0, residentAddress, PAGE_WINDOW - residentAddress)];
	}

	place({ records, loopRecord }: TsfmStream): StreamLocation {
		if (this.region.free < JUMP_BYTES) this.openPage();
		const start = this.region.end;
		let loop = STOPPED;
		let placed = 0;
		do {
			const { region } = this;
			const { page, address } = region.end;
			const segment = compressRecords(
				records.slice(placed),
				loopRecord - placed,
				region.free - JUMP_BYTES
			);
			if (segment.loopOffset !== null) loop = { page, address: address + segment.loopOffset };
			placed += segment.recordCount;
			region.add(segment.bytes);
			region.add(jumpBytes(placed < records.length ? this.openPage() : loop));
		} while (placed < records.length);
		return start;
	}

	placed(starts: StreamLocation[]): PlacedStreams {
		const [resident, ...pages] = this.regions;
		if (pages.length > MUSIC_PAGES.length) {
			const size = this.regions.reduce((total, region) => total + region.size, 0);
			const capacity = PAGE_WINDOW - this.residentAddress + MUSIC_PAGES.length * PAGE_BYTES;
			throw new Error(
				`The packed song needs ${size} bytes; a TurboSound FM tape holds ${capacity}`
			);
		}
		return { starts, resident: resident!.data, pages };
	}

	private get region(): MemoryRegion {
		return this.regions.at(-1)!;
	}

	private openPage(): StreamLocation {
		const page = MUSIC_PAGES[this.regions.length - 1] ?? 0;
		this.regions.push(new MemoryRegion(page, PAGE_WINDOW, PAGE_BYTES));
		return this.region.end;
	}
}

export function placeStreams(
	streams: readonly TsfmStream[],
	residentAddress: number
): PlacedStreams {
	const memory = new StreamMemory(residentAddress);
	return memory.placed(streams.map((stream) => memory.place(stream)));
}
