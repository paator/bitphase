import { operandCommand, type StreamCommand } from './stream-command';
import type { RegisterWrite, Ym2203Frame } from './ym2203-frame';

const KEY_REGISTER = 0x28;
const VOICE_COUNT = 3;
const OPERATOR_OFFSETS = [0, 4, 8, 12];

const SSG_NOISE = 6;
const SSG_MIXER = 7;
const SSG_VOLUME = 8;
const SSG_ENVELOPE_LOW = 11;
const SSG_ENVELOPE_HIGH = 12;
const SSG_ENVELOPE_SHAPE = 13;

export interface StreamEncoder {
	encodeFrame(frame: Ym2203Frame): StreamCommand[];
	encodeLoopFrame(frame: Ym2203Frame, song: readonly Ym2203Frame[]): StreamCommand[];
}

abstract class FmStreamEncoder implements StreamEncoder {
	private readonly known = new Map<number, number>();

	protected abstract owns(write: RegisterWrite): boolean;
	protected abstract commands(writes: readonly RegisterWrite[]): StreamCommand[];

	encodeFrame(frame: Ym2203Frame): StreamCommand[] {
		const writes = this.ownWrites(frame);
		this.remember(writes);
		return this.commands(writes);
	}

	encodeLoopFrame(frame: Ym2203Frame, song: readonly Ym2203Frame[]): StreamCommand[] {
		const writes = this.ownWrites(frame);
		const restored = this.registersChangedBy(song.flatMap((played) => this.ownWrites(played)));
		const written = new Set(writes.map(({ register }) => register));
		this.remember(writes);
		return this.commands([
			...restored.filter(({ register }) => !written.has(register)),
			...writes
		]);
	}

	private ownWrites({ fmWrites }: Ym2203Frame): RegisterWrite[] {
		return fmWrites.filter((write) => this.owns(write));
	}

	private remember(writes: readonly RegisterWrite[]): void {
		for (const { register, value } of writes) this.known.set(register, value);
	}

	private registersChangedBy(writes: readonly RegisterWrite[]): RegisterWrite[] {
		const final = new Map(writes.map(({ register, value }) => [register, value]));
		const changed = [...this.known].filter(
			([register, value]) => final.get(register) !== value
		);
		const keyLast = changed.sort(([left], [right]) => right - left);
		return keyLast.map(([register, value]) => ({ register, value }));
	}
}

class FmControlEncoder extends FmStreamEncoder {
	private static readonly TIMER = [0x25, 0x24, 0x27];
	private static readonly EXTENDED_PITCH = [0xad, 0xa9, 0xac, 0xa8, 0xae, 0xaa];

	protected owns({ register }: RegisterWrite): boolean {
		return (
			FmControlEncoder.TIMER.includes(register) ||
			FmControlEncoder.EXTENDED_PITCH.includes(register)
		);
	}

	protected commands(writes: readonly RegisterWrite[]): StreamCommand[] {
		const values = new Map(writes.map(({ register, value }) => [register, value]));
		return [
			...operandCommand(0x80, FmControlEncoder.TIMER, values, 0x10),
			...operandCommand(0x00, FmControlEncoder.EXTENDED_PITCH, values, 0x40)
		];
	}
}

class FmVoiceEncoder extends FmStreamEncoder {
	private static readonly ENVELOPE = [0x50, 0x60, 0x70, 0x80];
	private static readonly LEVEL = [0x30, 0x40, 0x90];
	private static readonly PITCH = [0xa4, 0xa0, 0xb0];

	constructor(private readonly voice: number) {
		super();
	}

	protected owns({ register, value }: RegisterWrite): boolean {
		if (register === KEY_REGISTER) return (value & 3) === this.voice;
		const isVoiceRegister = register >= 0x30 && (register < 0xa8 || register >= 0xb0);
		return isVoiceRegister && (register & 3) === this.voice;
	}

	protected commands(writes: readonly RegisterWrite[]): StreamCommand[] {
		const commands: StreamCommand[] = [];
		const values = new Map<number, number>();
		for (const { register, value } of writes) {
			if (register !== KEY_REGISTER) {
				values.set(register - this.voice, value);
				continue;
			}
			commands.push(...this.voiceCommands(values));
			commands.push({ code: 0xa0 | (value >> 4), operands: [], endFlag: 0x10 });
			values.clear();
		}
		return [...commands, ...this.voiceCommands(values)];
	}

	private voiceCommands(values: ReadonlyMap<number, number>): StreamCommand[] {
		return [
			...this.operatorCommands(0x00, FmVoiceEncoder.ENVELOPE, values),
			...this.operatorCommands(0x40, FmVoiceEncoder.LEVEL, values, 0x08),
			...operandCommand(0x80, FmVoiceEncoder.PITCH, values, 0x10)
		];
	}

	private operatorCommands(
		code: number,
		registers: readonly number[],
		values: ReadonlyMap<number, number>,
		endFlag?: number
	): StreamCommand[] {
		return OPERATOR_OFFSETS.flatMap((offset) =>
			operandCommand(
				code | (offset << 2),
				registers.map((register) => register + offset),
				values,
				endFlag
			)
		);
	}
}

abstract class SsgStreamEncoder implements StreamEncoder {
	private previous: readonly number[] = [];

	protected abstract commands(
		registers: readonly number[],
		changed: (register: number) => boolean,
		restartsEnvelope: boolean
	): StreamCommand[];

	encodeFrame(frame: Ym2203Frame): StreamCommand[] {
		return this.encodeAfter(frame, [this.previous]);
	}

	encodeLoopFrame(frame: Ym2203Frame, song: readonly Ym2203Frame[]): StreamCommand[] {
		return this.encodeAfter(frame, [this.previous, song.at(-1)!.ssgRegisters]);
	}

	private encodeAfter(
		{ ssgRegisters, restartsEnvelope }: Ym2203Frame,
		origins: readonly (readonly number[])[]
	): StreamCommand[] {
		const { previous } = this;
		this.previous = ssgRegisters;
		return this.commands(
			ssgRegisters,
			(register) => origins.some((origin) => origin[register] !== ssgRegisters[register]),
			restartsEnvelope || ssgRegisters[SSG_ENVELOPE_SHAPE] !== previous[SSG_ENVELOPE_SHAPE]
		);
	}
}

class SsgToneEncoder extends SsgStreamEncoder {
	constructor(private readonly voice: number) {
		super();
	}

	protected commands(
		registers: readonly number[],
		changed: (register: number) => boolean
	): StreamCommand[] {
		const low = this.voice * 2;
		const high = low + 1;
		const volume = SSG_VOLUME + this.voice;
		const lowOperand = changed(low) ? [registers[low]!] : [];
		const commands: StreamCommand[] = [];
		if (changed(high)) {
			commands.push({
				code: 0x80 | registers[high]! | (lowOperand.length << 4),
				operands: lowOperand,
				endFlag: 0x20
			});
		}
		const lowWithVolume = changed(high) ? [] : lowOperand;
		if (changed(volume) || lowWithVolume.length > 0) {
			commands.push({
				code: registers[volume]! | (lowWithVolume.length << 5),
				operands: lowWithVolume,
				endFlag: 0x40
			});
		}
		return [...commands, ...this.mixerCommand(registers[SSG_MIXER]!, changed(SSG_MIXER))];
	}

	private mixerCommand(mixer: number, isChanged: boolean): StreamCommand[] {
		const tone = (mixer >> this.voice) & 1;
		const noise = (mixer >> (this.voice + VOICE_COUNT)) & 1;
		return isChanged ? [{ code: 0xf0 | (noise << 1) | tone, operands: [], endFlag: 0x04 }] : [];
	}
}

class SsgEnvelopeEncoder extends SsgStreamEncoder {
	private static readonly PERIOD = [SSG_ENVELOPE_LOW, SSG_ENVELOPE_HIGH];

	protected commands(
		registers: readonly number[],
		changed: (register: number) => boolean,
		restartsEnvelope: boolean
	): StreamCommand[] {
		const period = new Map(
			SsgEnvelopeEncoder.PERIOD.filter(changed).map((register) => [
				register,
				registers[register]!
			])
		);
		const commands = operandCommand(0xf0, SsgEnvelopeEncoder.PERIOD, period, 0x04);
		if (changed(SSG_NOISE)) {
			commands.push({ code: registers[SSG_NOISE]!, operands: [], endFlag: 0x40 });
		}
		if (restartsEnvelope) {
			commands.push({
				code: 0x80 | registers[SSG_ENVELOPE_SHAPE]!,
				operands: [],
				endFlag: 0x20
			});
		}
		return commands;
	}
}

export function createChipEncoders(): StreamEncoder[] {
	const voices = Array.from({ length: VOICE_COUNT }, (_, voice) => voice);
	return [
		new FmControlEncoder(),
		...voices.map((voice) => new FmVoiceEncoder(voice)),
		...voices.map((voice) => new SsgToneEncoder(voice)),
		new SsgEnvelopeEncoder()
	];
}
