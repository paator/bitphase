const BACK_REFERENCE = 0xe0;
const REFERENCE_BYTES = 3;
const LONGEST_DISTANCE = 0xfff;
const LONGEST_REFERENCE = 0xff;
const DEEPEST_NESTING = 4;

export interface StreamRecord {
	bytes: readonly number[];
	duration: number;
}

export interface CompressedRecords {
	bytes: number[];
	recordCount: number;
	loopOffset: number | null;
}

interface PackedEntry {
	start: number;
	offset: number;
	depth: number;
}

interface Match {
	entry: PackedEntry;
	entryCount: number;
	recordCount: number;
	depth: number;
}

class RecordCompressor {
	private readonly identities: number[];
	private readonly sourceOffsets: number[] = [0];
	private readonly entries: PackedEntry[] = [];
	private readonly bytes: number[] = [];
	private windowStart = 0;

	constructor(
		private readonly records: readonly StreamRecord[],
		private readonly loopRecord: number,
		private readonly capacity: number
	) {
		const known = new Map<string, number>();
		this.identities = records.map(({ bytes, duration }) => {
			const key = `${duration}:${bytes.join()}`;
			if (!known.has(key)) known.set(key, known.size);
			return known.get(key)!;
		});
		records.forEach(({ bytes }, index) =>
			this.sourceOffsets.push(this.sourceOffsets[index]! + bytes.length)
		);
	}

	compress(): CompressedRecords {
		let position = 0;
		let loopOffset: number | null = null;
		while (position < this.records.length) {
			const offset = this.bytes.length;
			const recordCount = this.packRecordsAt(position);
			if (recordCount === 0) break;
			if (position === this.loopRecord) loopOffset = offset;
			position += recordCount;
		}
		return { bytes: this.bytes, recordCount: position, loopOffset };
	}

	private packRecordsAt(position: number): number {
		const offset = this.bytes.length;
		const match = this.longestMatch(position);
		const packed = match
			? this.referenceBytes(offset - match.entry.offset, match.entryCount)
			: this.records[position]!.bytes;
		if (offset + packed.length > this.capacity) return 0;
		this.entries.push({ start: position, offset, depth: match?.depth ?? 0 });
		this.bytes.push(...packed);
		return match?.recordCount ?? 1;
	}

	private referenceBytes(distance: number, entryCount: number): number[] {
		return [BACK_REFERENCE | (distance >> 8), distance & 0xff, entryCount];
	}

	private longestMatch(position: number): Match | null {
		while (
			this.windowStart < this.entries.length &&
			this.bytes.length - this.entries[this.windowStart]!.offset > LONGEST_DISTANCE
		) {
			this.windowStart++;
		}
		let longest: Match | null = null;
		for (let index = this.windowStart; index < this.entries.length; index++) {
			const match = this.matchAt(index, position);
			if (match && match.recordCount > (longest?.recordCount ?? 0)) longest = match;
		}
		if (!longest) return null;
		const end = position + longest.recordCount;
		const covered = this.sourceOffsets[end]! - this.sourceOffsets[position]!;
		return covered > REFERENCE_BYTES ? longest : null;
	}

	private matchAt(index: number, position: number): Match | null {
		const entry = this.entries[index]!;
		const shared = this.sharedRecords(entry.start, position);
		let entryCount = 0;
		let recordCount = 0;
		let depth = 0;
		while (entryCount < LONGEST_REFERENCE && index + entryCount < this.entries.length) {
			const candidate = this.entries[index + entryCount]!;
			const end = (this.entries[index + entryCount + 1]?.start ?? position) - entry.start;
			if (end > shared || candidate.depth >= DEEPEST_NESTING) break;
			depth = Math.max(depth, candidate.depth);
			recordCount = end;
			entryCount++;
		}
		return entryCount > 0 ? { entry, entryCount, recordCount, depth: depth + 1 } : null;
	}

	private sharedRecords(start: number, position: number): number {
		const end = position < this.loopRecord ? this.loopRecord : this.records.length;
		const limit = Math.min(position - start, end - position);
		let length = 0;
		while (
			length < limit &&
			this.identities[start + length] === this.identities[position + length]
		) {
			length++;
		}
		return length;
	}
}

export function compressRecords(
	records: readonly StreamRecord[],
	loopRecord: number,
	capacity: number
): CompressedRecords {
	return new RecordCompressor(records, loopRecord, capacity).compress();
}
