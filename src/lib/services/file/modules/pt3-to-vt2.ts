const PT3_MAGIC_PREFIXES = ['ProTracker 3.', 'Vortex Tracker II'];

const MAX_PAT_LEN = 256;
const DEF_PAT_LEN = 64;
const MAX_PAT_NUM = 84;
const MAX_SAM_LEN = 64;
const MAX_ORN_LEN = 255;

const NOTES = ['C-', 'C#', 'D-', 'D#', 'E-', 'F-', 'F#', 'G-', 'G#', 'A-', 'A#', 'B-'];

interface SampleTick {
	addToTon: number;
	tonAccumulation: boolean;
	amplitude: number;
	amplitudeSliding: boolean;
	amplitudeSlideUp: boolean;
	envelopeEnabled: boolean;
	envelopeOrNoiseAccumulation: boolean;
	addToEnvelopeOrNoise: number;
	mixerTon: boolean;
	mixerNoise: boolean;
}

interface Ornament {
	loop: number;
	length: number;
	items: number[];
}

interface Sample {
	loop: number;
	length: number;
	items: SampleTick[];
}

const POSITION_LIST = 0xc9;
const POSITION_LIST_END = 0xff;
const TURBOSOUND_MARKER = 0x62;
const NO_TURBOSOUND_PATTERNS = 0x20;
const PT36_TURBOSOUND_PATTERNS = 48;
const MAX_POSITIONS = 255;
const MIN_PATTERN_ADDRESS = 100;
const MAX_COMMAND_DELAY = 15;
const COMMAND_PARAMETER_MASK = 0xff;

interface AdditionalCommand {
	number: number;
	delay: number;
	parameter: number;
}

interface ChannelLine {
	note: number;
	sample: number;
	ornament: number;
	volume: number;
	envelope: number;
	additionalCommands: AdditionalCommand[];
}

interface PatternLine {
	noise: number;
	envelope: number;
	channel: [ChannelLine, ChannelLine, ChannelLine];
}

interface Pattern {
	length: number;
	items: PatternLine[];
}

interface VTM {
	title: string;
	author: string;
	tonTable: number;
	initialDelay: number;
	chipFreq: number;
	intFreq: number;
	featuresLevel: number;
	vortexModuleHeader: boolean;
	positions: { value: number[]; length: number; loop: number };
	ornaments: (Ornament | null)[];
	samples: (Sample | null)[];
	patterns: (Pattern | null)[];
}

function readU8(data: Uint8Array, offset: number): number {
	return offset < data.length ? data[offset] : 0;
}

function readU16LE(data: Uint8Array, offset: number): number {
	if (offset + 1 >= data.length) return 0;
	return data[offset] | (data[offset + 1] << 8);
}

function readS16LE(data: Uint8Array, offset: number): number {
	const u = readU16LE(data, offset);
	return u > 32767 ? u - 65536 : u;
}

function readString(data: Uint8Array, offset: number, length: number): string {
	let s = '';
	for (let i = 0; i < length && offset + i < data.length; i++) {
		const c = data[offset + i];
		s += c >= 32 ? String.fromCharCode(c) : ' ';
	}
	return s.trimEnd();
}

function int4ToStr(i: number): string {
	if (i === 0) return '....';
	if (i < 16) return '...' + i.toString(16).toUpperCase();
	if (i < 256) return '..' + i.toString(16).toUpperCase().padStart(2, '0');
	if (i < 0x1000) return '.' + i.toString(16).toUpperCase().padStart(3, '0');
	return i.toString(16).toUpperCase().padStart(4, '0');
}

function int2ToStr(i: number): string {
	if (i === 0) return '..';
	if (i < 16) return '.' + i.toString(16).toUpperCase();
	return i.toString(16).toUpperCase().padStart(2, '0');
}

function int1ToStr(i: number): string {
	if (i === 0) return '.';
	return i.toString(16).toUpperCase();
}

function noteToStr(i: number): string {
	if (i === -1) return '---';
	if (i === -2) return 'R--';
	const octave = Math.floor(i / 12) + 1;
	if (octave < 1) return 'C-1';
	if (octave > 8) return 'B-8';
	return NOTES[i % 12] + octave;
}

function sampToStr(i: number): string {
	if (i === 0) return '.';
	if (i < 16) return i.toString(16).toUpperCase();
	return String.fromCharCode('A'.charCodeAt(0) + i - 10);
}

function getSampleString(sl: SampleTick): string {
	let r = sl.mixerTon ? 'T' : '.';
	r += sl.mixerNoise ? 'N' : '.';
	r += sl.envelopeEnabled ? 'E' : '.';
	r += ' ';
	r += sl.addToTon >= 0 ? '+' + sl.addToTon.toString(16).toUpperCase().padStart(3, '0') : '-' + (-sl.addToTon).toString(16).toUpperCase().padStart(3, '0');
	r += sl.tonAccumulation ? '^ ' : '_ ';
	r += sl.addToEnvelopeOrNoise >= 0 ? '+' + (sl.addToEnvelopeOrNoise & 0xff).toString(16).toUpperCase().padStart(2, '0') : '-' + ((-sl.addToEnvelopeOrNoise) & 0xff).toString(16).toUpperCase().padStart(2, '0');
	r += sl.envelopeOrNoiseAccumulation ? '^ ' : '_ ';
	r += sl.amplitude.toString(16).toUpperCase();
	r += sl.amplitudeSliding ? (sl.amplitudeSlideUp ? '+' : '-') : '_';
	return r;
}

function commandToStr({ number, delay, parameter }: AdditionalCommand): string {
	return (
		int1ToStr(number) +
		int1ToStr(Math.min(delay, MAX_COMMAND_DELAY)) +
		int2ToStr(parameter & COMMAND_PARAMETER_MASK)
	);
}

function getPatternLineString(pat: Pattern, line: number): string {
	const item = pat.items[line];
	let r = int4ToStr(item.envelope) + '|';
	r += int2ToStr(item.noise) + '|';
	for (let ch = 0; ch < 3; ch++) {
		const c = item.channel[ch];
		r += (ch > 0 ? '|' : '') + noteToStr(c.note) + ' ' + sampToStr(c.sample) + int1ToStr(c.envelope) + int1ToStr(c.ornament) + int1ToStr(c.volume) + ' ';
		r += [...c.additionalCommands].reverse().map(commandToStr).join(' ') || '....';
	}
	return r;
}

function pt3Magic(data: Uint8Array): string | undefined {
	const header = String.fromCharCode(...data.slice(0, 32));
	return PT3_MAGIC_PREFIXES.find((prefix) => header.startsWith(prefix));
}

/**
 * Checks the order and the pattern pointers. Modules play without their header text, so some have
 * it replaced or erased.
 */
function hasPT3Layout(data: Uint8Array): boolean {
	const end = data.indexOf(POSITION_LIST_END, POSITION_LIST);
	const patternsPointer = readU16LE(data, 0x67);
	if (end <= POSITION_LIST || end - POSITION_LIST > MAX_POSITIONS) return false;
	if (readU8(data, 0x64) === 0 || patternsPointer <= end) return false;
	return data.slice(POSITION_LIST, end).every((position) => {
		if (position % 3 !== 0 || position / 3 > MAX_PAT_NUM) return false;
		return [0, 2, 4].every((channel) => {
			const pointer = readU16LE(data, patternsPointer + position * 2 + channel);
			return pointer >= MIN_PATTERN_ADDRESS && pointer < data.length;
		});
	});
}

export function isPT3Buffer(buffer: ArrayBuffer): boolean {
	const data = new Uint8Array(buffer);
	return pt3Magic(data) !== undefined || hasPT3Layout(data);
}

function parsePT3(data: Uint8Array): VTM {
	const size = data.length;
	if (size < 0xc9 + 1) {
		throw new Error('PT3 file too small');
	}

	const headerStr = String.fromCharCode(...data.slice(0, Math.min(32, size)));
	const magic = pt3Magic(data);
	if (!magic && !hasPT3Layout(data)) {
		const preview = headerStr.replace(/[^\x20-\x7e]/g, '.').slice(0, 32);
		throw new Error(`Invalid PT3 file: wrong magic (got "${preview}")`);
	}

	const isProTracker = magic === 'ProTracker 3.';
	let featuresLevel = 1;
	if (isProTracker) {
		const ver = data[13];
		if (ver >= 0x30 && ver <= 0x35) featuresLevel = 0;
		else if (ver >= 0x37 && ver <= 0x39) featuresLevel = 2;
	}

	const vortexModuleHeader = !isProTracker;
	const title = readString(data, 0x1e, 32);
	const author = readString(data, 0x42, 32);
	const tonTable = readU8(data, 0x63);
	const initialDelay = readU8(data, 0x64);
	const loopPosition = readU8(data, 0x66);
	const patternsPointer = readU16LE(data, 0x67);

	const samplePointers: number[] = [];
	for (let i = 0; i < 32; i++) {
		samplePointers.push(readU16LE(data, 0x69 + i * 2));
	}

	const ornamentPointers: number[] = [];
	for (let i = 0; i < 16; i++) {
		ornamentPointers.push(readU16LE(data, 0xa9 + i * 2));
	}

	const positions: number[] = [];
	let pos = 0;
	while (pos < 256 && readU8(data, 0xc9 + pos) !== 255) {
		positions.push(Math.floor(readU8(data, 0xc9 + pos) / 3));
		pos++;
	}

	const vtm: VTM = {
		title,
		author,
		tonTable,
		initialDelay,
		chipFreq: 1773400,
		intFreq: 50,
		featuresLevel,
		vortexModuleHeader,
		positions: { value: [], length: positions.length, loop: loopPosition },
		ornaments: new Array(17).fill(null),
		samples: new Array(32).fill(null),
		patterns: new Array(MAX_PAT_NUM + 2).fill(null)
	};

	for (let i = 1; i <= 15; i++) {
		const ptr = ornamentPointers[i];
		if (ptr === 0 || ptr + 2 >= size) continue;
		const loop = readU8(data, ptr);
		const length = readU8(data, ptr + 1);
		const items: number[] = [];
		for (let j = 0; j < length && ptr + 2 + j < size; j++) {
			let v = readU8(data, ptr + 2 + j);
			if (v > 127) v -= 256;
			items.push(v);
		}
		vtm.ornaments[i] = { loop, length, items };
	}

	for (let i = 1; i <= 31; i++) {
		const ptr = samplePointers[i];
		if (ptr === 0 || ptr + 2 >= size) continue;
		const loop = readU8(data, ptr);
		const length = readU8(data, ptr + 1);
		if (loop > MAX_SAM_LEN - 1 || length > MAX_SAM_LEN) continue;

		const items: SampleTick[] = [];
		for (let j = 0; j < length; j++) {
			const off = ptr + 2 + j * 4;
			if (off + 4 >= size) break;

			const b2 = readU8(data, off);
			const b3 = readU8(data, off + 1);
			let addToEnvelopeOrNoise = (b2 >> 1) & 0x1f;
			if (addToEnvelopeOrNoise & 0x10) addToEnvelopeOrNoise -= 0x20;

			items.push({
				addToTon: readS16LE(data, off + 2),
				tonAccumulation: (b3 & 0x40) !== 0,
				amplitude: b3 & 0x0f,
				amplitudeSliding: (b2 & 0x80) !== 0,
				amplitudeSlideUp: (b2 & 0x40) !== 0,
				envelopeEnabled: (b2 & 1) === 0,
				envelopeOrNoiseAccumulation: (b3 & 0x20) !== 0,
				addToEnvelopeOrNoise,
				mixerTon: (b3 & 0x10) === 0,
				mixerNoise: (b3 & 0x80) === 0
			});
		}
		vtm.samples[i] = { loop, length, items };
	}

	const chPtr = [0, 0, 0];
	const skip = [1, 1, 1];
	const skipCounter = [1, 1, 1];
	const prevOrn = [0, 0, 0];
	let nsBase = 0;

	function patternInterpreter(vtm: VTM, patNum: number, lnNum: number, chNum: number): void {
		const pat = vtm.patterns[patNum];
		if (!pat) return;

		let ptr = chPtr[chNum];
		let quit = false;
		const commands = pat.items[lnNum].channel[chNum].additionalCommands;

		while (!quit && ptr < size) {
			const op = readU8(data, ptr);
			ptr++;

			if (op >= 0xf0 && op <= 0xff) {
				pat.items[lnNum].channel[chNum].envelope = 15;
				prevOrn[chNum] = op - 0xf0;
				pat.items[lnNum].channel[chNum].ornament = prevOrn[chNum];
				pat.items[lnNum].channel[chNum].sample = readU8(data, ptr) >> 1;
				ptr++;
			} else if (op >= 0xd1 && op <= 0xef) {
				pat.items[lnNum].channel[chNum].sample = op - 0xd0;
			} else if (op === 0xd0) {
				quit = true;
			} else if (op >= 0xc1 && op <= 0xcf) {
				pat.items[lnNum].channel[chNum].volume = op - 0xc0;
			} else if (op === 0xc0) {
				pat.items[lnNum].channel[chNum].note = -2;
				quit = true;
			} else if (op >= 0xb2 && op <= 0xbf) {
				pat.items[lnNum].channel[chNum].envelope = op - 0xb1;
				pat.items[lnNum].channel[chNum].ornament = prevOrn[chNum];
				pat.items[lnNum].envelope = (readU8(data, ptr) << 8) | readU8(data, ptr + 1);
				ptr += 2;
			} else if (op === 0xb1) {
				skip[chNum] = readU8(data, ptr);
				ptr++;
			} else if (op === 0xb0) {
				pat.items[lnNum].channel[chNum].envelope = 15;
				pat.items[lnNum].channel[chNum].ornament = prevOrn[chNum];
			} else if (op >= 0x50 && op <= 0xaf) {
				pat.items[lnNum].channel[chNum].note = op - 0x50;
				quit = true;
			} else if (op >= 0x40 && op <= 0x4f) {
				if (op === 0x40 && pat.items[lnNum].channel[chNum].envelope === 0) {
					pat.items[lnNum].channel[chNum].envelope = 15;
				}
				prevOrn[chNum] = op - 0x40;
				pat.items[lnNum].channel[chNum].ornament = prevOrn[chNum];
			} else if (op >= 0x20 && op <= 0x3f) {
				nsBase = op - 0x20;
			} else if (op >= 0x10 && op <= 0x1f) {
				if (op === 0x10) {
					pat.items[lnNum].channel[chNum].envelope = 15;
				} else {
					pat.items[lnNum].channel[chNum].envelope = op - 0x10;
					pat.items[lnNum].envelope = (readU8(data, ptr) << 8) | readU8(data, ptr + 1);
					ptr += 2;
				}
				pat.items[lnNum].channel[chNum].ornament = prevOrn[chNum];
				pat.items[lnNum].channel[chNum].sample = readU8(data, ptr) >> 1;
				ptr++;
			} else if ((op >= 0x08 && op <= 0x09) || (op >= 0x01 && op <= 0x05)) {
				commands.push({ number: op, delay: 0, parameter: 0 });
			}
		}

		const hasBytes = (n: number) => ptr + n <= size;
		const commandsInOperandOrder = [...commands].reverse();
		for (const cmd of commandsInOperandOrder) {
			if (cmd.number === 1) {
				if (hasBytes(3)) {
					cmd.delay = readU8(data, ptr);
					ptr++;
					const tmp = readS16LE(data, ptr);
					ptr += 2;
					cmd.parameter = tmp < 0 ? -tmp : tmp;
					if (tmp < 0) cmd.number++;
				} else {
					ptr = Math.min(ptr + 3, size);
				}
			} else if (cmd.number === 2) {
				cmd.number++;
				if (hasBytes(5)) {
					cmd.delay = readU8(data, ptr);
					ptr += 3;
					const tmp = readS16LE(data, ptr);
					ptr += 2;
					cmd.parameter = tmp < 0 ? -tmp : tmp;
				} else {
					ptr = Math.min(ptr + 5, size);
				}
			} else if (cmd.number === 3 || cmd.number === 4) {
				cmd.number++;
				if (hasBytes(1)) {
					cmd.parameter = readU8(data, ptr);
					ptr++;
				}
			} else if (cmd.number === 5) {
				cmd.number++;
				if (hasBytes(2)) {
					cmd.parameter = (readU8(data, ptr) << 4) | readU8(data, ptr + 1);
					ptr += 2;
				} else {
					ptr = Math.min(ptr + 2, size);
				}
			} else if (cmd.number === 8) {
				cmd.number++;
				if (hasBytes(3)) {
					cmd.delay = readU8(data, ptr);
					ptr++;
					const tmp = readS16LE(data, ptr);
					ptr += 2;
					cmd.parameter = tmp < 0 ? -tmp : tmp;
					if (tmp < 0) cmd.number++;
				} else {
					ptr = Math.min(ptr + 3, size);
				}
			} else if (cmd.number === 9) {
				cmd.number = 0x0b;
				if (hasBytes(1)) {
					cmd.parameter = readU8(data, ptr);
					ptr++;
				}
			}
		}

		chPtr[chNum] = ptr;
		skipCounter[chNum] = skip[chNum];
	}

	function decodePattern(j: number, jj: number): void {
		if (vtm.patterns[j] !== null) return;

		const items: PatternLine[] = [];
		for (let i = 0; i < MAX_PAT_LEN; i++) {
			items.push({
				noise: 0,
				envelope: 0,
				channel: [
					{ note: -1, sample: 0, ornament: 0, volume: 0, envelope: 0, additionalCommands: [] },
					{ note: -1, sample: 0, ornament: 0, volume: 0, envelope: 0, additionalCommands: [] },
					{ note: -1, sample: 0, ornament: 0, volume: 0, envelope: 0, additionalCommands: [] }
				]
			});
		}

		vtm.patterns[j] = { length: 0, items };

		for (let k = 0; k < 3; k++) {
			prevOrn[k] = 0;
			skipCounter[k] = 1;
			skip[k] = 1;
			chPtr[k] = readU16LE(data, patternsPointer + jj * 6 + k * 2);
		}
		nsBase = 0;

		let i = 0;
		let quit = false;
		while (i < MAX_PAT_LEN && !quit) {
			for (let k = 0; k < 3; k++) {
				skipCounter[k]--;
				if (skipCounter[k] === 0) {
					if (k === 0 && readU8(data, chPtr[0]) === 0) {
						i--;
						quit = true;
						break;
					}
					patternInterpreter(vtm, j, i, k);
				}
			}
			if (!quit && i >= 0) {
				vtm.patterns[j]!.items[i].noise = nsBase;
			}
			i++;
		}
		vtm.patterns[j]!.length = i;
	}

	for (let p = 0; p < positions.length; p++) {
		const j = positions[p];
		vtm.positions.value.push(j);
		decodePattern(j, j);
	}
	vtm.positions.loop = loopPosition;

	return vtm;
}

function vtmToVT2Text(vtm: VTM): string {
	const lines: string[] = [];

	lines.push('[Module]');
	lines.push(vtm.vortexModuleHeader ? 'VortexTrackerII=1' : 'VortexTrackerII=0');
	lines.push('Version=3.' + (5 + vtm.featuresLevel));
	lines.push('Title=' + vtm.title);
	lines.push('Author=' + vtm.author);
	lines.push('NoteTable=' + vtm.tonTable);
	lines.push('ChipFreq=' + vtm.chipFreq);
	lines.push('IntFreq=' + vtm.intFreq);
	lines.push('Speed=' + vtm.initialDelay);
	lines.push('Noise=HEX');
	lines.push('PlayOrder=' + vtm.positions.value.map((v, i) => (i === vtm.positions.loop ? 'L' : '') + v).join(','));
	lines.push('');
	lines.push('');

	for (let i = 1; i <= 15; i++) {
		lines.push('[Ornament' + i + ']');
		const orn = vtm.ornaments[i];
		if (!orn) {
			lines.push('L0');
		} else {
			const parts: string[] = [];
			for (let j = 0; j < orn.items.length; j++) {
				parts.push((j === orn.loop ? 'L' : '') + orn.items[j]);
			}
			lines.push(parts.join(','));
		}
		lines.push('');
	}

	for (let i = 1; i <= 31; i++) {
		lines.push('[Sample' + i + ']');
		const sam = vtm.samples[i];
		if (!sam) {
			lines.push('... +000_ +00_ 0_ L');
		} else {
			for (let j = 0; j < sam.items.length; j++) {
				let line = getSampleString(sam.items[j]);
				if (j === sam.loop) line += ' L';
				lines.push(line);
			}
		}
		lines.push('');
	}

	for (let i = 0; i <= MAX_PAT_NUM; i++) {
		const pat = vtm.patterns[i];
		if (!pat) continue;
		lines.push('[Pattern' + i + ']');
		const len = pat.length > 0 ? pat.length : DEF_PAT_LEN;
		for (let j = 0; j < len; j++) {
			if (j < pat.items.length) {
				lines.push(getPatternLineString(pat, j));
			} else {
				lines.push('....|..|--- .... ....|--- .... ....|--- .... ....');
			}
		}
		lines.push('');
	}

	return lines.join('\n');
}

const TURBOSOUND_FOOTERS: Record<string, number> = { '02TS': 2, '03TS': 3 };
const TURBOSOUND_TAG_BYTES = 4;
const TURBOSOUND_ENTRY_BYTES = 6;

function turboSoundModuleCount(data: Uint8Array): number {
	return TURBOSOUND_FOOTERS[String.fromCharCode(...data.slice(-TURBOSOUND_TAG_BYTES))] ?? 0;
}

export function isTurboSoundPT3(buffer: ArrayBuffer): boolean {
	const data = new Uint8Array(buffer);
	const count = turboSoundModuleCount(data);
	return count > 0 && data.length >= count * TURBOSOUND_ENTRY_BYTES + TURBOSOUND_TAG_BYTES;
}

export function splitTurboSoundPT3(buffer: ArrayBuffer): ArrayBuffer[] {
	const data = new Uint8Array(buffer);
	const count = turboSoundModuleCount(data);
	const footerOffset = data.length - count * TURBOSOUND_ENTRY_BYTES - TURBOSOUND_TAG_BYTES;
	const sizes = Array.from({ length: count }, (_, index) =>
		readU16LE(data, footerOffset + index * TURBOSOUND_ENTRY_BYTES + 4)
	);
	if (sizes.reduce((sum, size) => sum + size, 0) !== footerOffset) {
		throw new Error(
			`TurboSound PT3: module sizes ${sizes.join(' + ')} don't match the ${footerOffset} bytes before the footer`
		);
	}
	let offset = 0;
	return sizes.map((size) => buffer.slice(offset, (offset += size)));
}

function legacyTurboSoundPatternCount(data: Uint8Array): number | null {
	const magic = String.fromCharCode(...data.slice(0, 14));
	if (/^ProTracker 3\.[7-9]/.test(magic)) {
		return data[TURBOSOUND_MARKER] === NO_TURBOSOUND_PATTERNS ? null : data[TURBOSOUND_MARKER];
	}
	return magic === 'ProTracker 3.6' ? PT36_TURBOSOUND_PATTERNS : null;
}

export function splitLegacyTurboSoundPT3(buffer: ArrayBuffer): ArrayBuffer[] | null {
	const data = new Uint8Array(buffer);
	if (data.length <= POSITION_LIST) return null;
	const patternCount = legacyTurboSoundPatternCount(data);
	if (patternCount === null) return null;

	const end = data.indexOf(POSITION_LIST_END, POSITION_LIST);
	const positions = [...data.slice(POSITION_LIST, end < 0 ? data.length : end)];
	if (positions.length === 0) return null;
	const patternsPointer = readU16LE(data, 0x67);
	const isPattern = (index: number) =>
		[0, 1, 2].every((channel) => {
			const pointer = readU16LE(data, patternsPointer + index * 6 + channel * 2);
			return pointer >= MIN_PATTERN_ADDRESS && pointer < data.length;
		});
	const isPt36 = data[13] === '6'.charCodeAt(0);
	const first = new Uint8Array(data);
	const second = new Uint8Array(data);
	for (const [index, position] of positions.entries()) {
		const firstPattern = Math.floor(position / 3);
		const pairedPattern = patternCount - firstPattern - 1;
		if (pairedPattern < 0 || (isPt36 && pairedPattern >= firstPattern)) return null;
		if (!isPattern(firstPattern) || !isPattern(pairedPattern)) return null;
		first[POSITION_LIST + index] = pairedPattern * 3;
		second[POSITION_LIST + index] = pairedPattern * 3;
		const source = patternsPointer + firstPattern * 6;
		first.set(data.slice(source, source + 6), patternsPointer + pairedPattern * 6);
	}
	return [first.buffer, second.buffer];
}

export function convertPT3ToVT2(buffer: ArrayBuffer): string {
	const data = new Uint8Array(buffer);
	const vtm = parsePT3(data);
	return vtmToVT2Text(vtm);
}
