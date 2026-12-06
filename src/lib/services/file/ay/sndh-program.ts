import { ATARI_ST_CHIP_FREQUENCY } from '../../../chips/ay/schema';
import { mapUint8SampleToVolumeLevel, type AyChipVariant } from '../../../chips/ay/ay-sample-lut';
import { sidVolumeLevel } from './ay-export-utils';
import type { Actn, Lane, Mods, Taym, Tlan } from '../taym/model';
import { poolFor } from '../taym/model';
import {
	AY_AMP_REGS,
	AY_VARIANT_YM,
	CLOCK_ABS_RATE_HZ,
	CMD_MODULATE,
	CMD_START,
	CMD_STOP,
	FIX16_ONE,
	NO_LOOP,
	SRC_BIND_LANE,
	SRC_INLINE_VALUE,
	TGT_SAMPLE_AMPLITUDE,
	TLAN_NONE,
	TLAN_UNCHANGED,
	TM_ABSOLUTE
} from '../taym/spec';
import { encodeMfpDelay, type MfpDelay } from './sndh-mfp';

export const SNDH_TIMER_IDS = ['A', 'B', 'D'] as const;
export type SndhTimerId = (typeof SNDH_TIMER_IDS)[number];

export const SNDH_STEP_WRITES = 6;

export type SndhWrite = { register: number; value: number };

export type SndhEffectStep = MfpDelay & { writes: SndhWrite[] };

export type SndhProgram =
	| { kind: 'effect'; loop: number; steps: SndhEffectStep[] }
	| {
			kind: 'sample';
			register: number;
			delay: MfpDelay;
			loop: number;
			bytes: number[];
	  };

export type SndhCommand =
	| { timer: SndhTimerId; command: 'stop' }
	| { timer: SndhTimerId; command: 'start' | 'modulate'; program: number };

export type SndhFrame = {
	pairs: number[];
	commands: SndhCommand[];
};

export type SndhCompiled = {
	interruptHz: number;
	frameCount: number;
	loopFrame: number | null;
	usedTimers: SndhTimerId[];
	programs: SndhProgram[];
	frames: SndhFrame[];
	data: Uint8Array;
};

type Binding = {
	target: number;
	values: number[] | null;
	inline: number;
	loop: number;
};

type Runtime = {
	active: boolean;
	hw: number | null;
	base: number;
	periods: number[] | null;
	bindings: Binding[];
};

const NO_PROGRAM_LOOP = -1;

function timerRateHz(value: number, clockMode: number, clockDivider: number, chipHz: number): number {
	if (value <= 0) {
		return 0;
	}
	if (clockMode === CLOCK_ABS_RATE_HZ) {
		return value / FIX16_ONE;
	}
	const divider = clockDivider > 0 ? clockDivider : 1;
	return chipHz / (divider * Math.max(1, value));
}

function readLane(taym: Taym, lane: Lane | Tlan): number[] {
	if ('valueType' in lane) {
		const pool = poolFor(taym, lane.valueType);
		return pool.slice(lane.valueOffset, lane.valueOffset + lane.length);
	}
	return taym.vu32.slice(lane.valueOffset, lane.valueOffset + lane.length);
}

function normalizeLoop(loop: number, length: number): number {
	if (length <= 0 || loop < 0 || loop === NO_LOOP || loop >= length) {
		return NO_PROGRAM_LOOP;
	}
	return loop;
}

function valueAt(values: number[], index: number): number {
	if (values.length === 0) {
		return 0;
	}
	return index < values.length ? values[index]! : values[values.length - 1]!;
}

function sortWrites(writes: SndhWrite[]): SndhWrite[] {
	return [...writes].sort((left, right) => {
		if (left.register === 13) return 1;
		if (right.register === 13) return -1;
		return left.register - right.register;
	});
}

class BeWriter {
	readonly bytes: number[] = [];

	u8(value: number): void {
		this.bytes.push(value & 0xff);
	}

	u16(value: number): void {
		this.u8(value >> 8);
		this.u8(value);
	}

	u32(value: number): void {
		this.u16(value >>> 16);
		this.u16(value);
	}

	even(): void {
		if (this.bytes.length & 1) {
			this.u8(0);
		}
	}

	patchU16(at: number, value: number): void {
		this.bytes[at] = (value >> 8) & 0xff;
		this.bytes[at + 1] = value & 0xff;
	}

	patchU32(at: number, value: number): void {
		this.patchU16(at, value >>> 16);
		this.patchU16(at + 2, value);
	}
}

function bindingLoop(binding: Binding): number {
	if (!binding.values) {
		return NO_PROGRAM_LOOP;
	}
	return normalizeLoop(binding.loop, binding.values.length);
}

function programLoop(rt: Runtime): number {
	const lane = rt.bindings.find((binding) => binding.values && binding.target !== TGT_SAMPLE_AMPLITUDE);
	if (lane) {
		return bindingLoop(lane);
	}
	const sample = rt.bindings.find((binding) => binding.target === TGT_SAMPLE_AMPLITUDE);
	if (sample) {
		return bindingLoop(sample);
	}
	if (rt.periods) {
		return normalizeLoop(0, rt.periods.length);
	}
	return NO_PROGRAM_LOOP;
}

function buildProgram(
	rt: Runtime,
	clockMode: number,
	clockDivider: number,
	chipHz: number,
	variant: AyChipVariant
): SndhProgram {
	const sample = rt.bindings.find((binding) => binding.target === TGT_SAMPLE_AMPLITUDE);
	if (sample?.values) {
		const amp = rt.bindings.find((binding) => AY_AMP_REGS.includes(binding.target));
		if (!amp) {
			throw new Error('SNDH sample timer is missing its volume register');
		}
		const extra = rt.bindings.filter(
			(binding) =>
				binding !== sample &&
				binding !== amp &&
				binding.values &&
				binding.target <= 13
		);
		if (extra.length > 0) {
			throw new Error('SNDH sample timer writes registers other than its volume');
		}
		const volume = amp.inline & 0x0f;
		const bytes = sample.values.map((byte) =>
			sidVolumeLevel(mapUint8SampleToVolumeLevel(byte, variant), volume, variant) & 0x0f
		);
		const rate = timerRateHz(rt.base, clockMode, clockDivider, chipHz);
		return {
			kind: 'sample',
			register: amp.target,
			delay: encodeMfpDelay(rate),
			loop: bindingLoop(sample),
			bytes
		};
	}

	const lanes = rt.bindings.filter((binding) => binding.values);
	const length = Math.max(
		1,
		...lanes.map((binding) => binding.values!.length),
		rt.periods?.length ?? 0
	);
	const loop = programLoop(rt);
	const steps: SndhEffectStep[] = [];
	for (let index = 0; index < length; index++) {
		const writes: SndhWrite[] = [];
		for (const binding of rt.bindings) {
			if (binding.target < 0 || binding.target > 13) {
				continue;
			}
			const value = binding.values ? valueAt(binding.values, index) : binding.inline;
			writes.push({ register: binding.target, value: value & 0xff });
		}
		if (writes.length > SNDH_STEP_WRITES) {
			throw new Error(
				`A timer effect writes ${writes.length} YM registers per step, and the SNDH player supports ${SNDH_STEP_WRITES}`
			);
		}
		const periodValue = rt.periods ? valueAt(rt.periods, index) : rt.base;
		const rate = timerRateHz(periodValue, clockMode, clockDivider, chipHz);
		steps.push({ ...encodeMfpDelay(rate), writes: sortWrites(writes) });
	}
	return { kind: 'effect', loop: loop === NO_PROGRAM_LOOP ? NO_PROGRAM_LOOP : loop, steps };
}

function applyBinding(taym: Taym, action: Actn): Binding {
	if (action.sourceMode === SRC_BIND_LANE) {
		const lane = taym.lanes[action.operand];
		if (!lane) {
			throw new Error(`SNDH timer lane ${action.operand} is missing`);
		}
		return {
			target: action.targetId,
			values: readLane(taym, lane),
			inline: 0,
			loop: lane.loopIndex
		};
	}
	if (action.sourceMode !== SRC_INLINE_VALUE) {
		throw new Error(`SNDH timer source mode ${action.sourceMode} is not supported`);
	}
	return { target: action.targetId, values: null, inline: action.operand, loop: NO_PROGRAM_LOOP };
}

function applyMod(taym: Taym, rt: Runtime, mod: Mods, replace: boolean): void {
	if (replace || mod.baseTimerValue !== 0) {
		if (mod.baseTimerValue !== 0) {
			rt.base = mod.baseTimerValue;
		}
	}
	if (mod.timerLaneRef === TLAN_NONE) {
		rt.periods = null;
	} else if (mod.timerLaneRef !== TLAN_UNCHANGED) {
		const lane = taym.tlanes[mod.timerLaneRef];
		if (!lane) {
			throw new Error(`SNDH timer period lane ${mod.timerLaneRef} is missing`);
		}
		if (lane.timingMode !== TM_ABSOLUTE) {
			throw new Error('SNDH export only supports absolute TAYM timer lanes');
		}
		rt.periods = readLane(taym, lane);
	}
	if (replace || mod.actionCount > 0) {
		const next = new Map<number, Binding>();
		if (!replace) {
			for (const binding of rt.bindings) {
				next.set(binding.target, binding);
			}
		}
		for (let offset = 0; offset < mod.actionCount; offset++) {
			const action = taym.actions[mod.firstAction + offset];
			if (!action) {
				throw new Error('SNDH timer action is missing');
			}
			const binding = applyBinding(taym, action);
			next.set(binding.target, binding);
		}
		rt.bindings = [...next.values()];
	}
}

function ownedRegisters(runtimes: Runtime[]): Set<number> {
	const owned = new Set<number>();
	for (const rt of runtimes) {
		if (!rt.active || rt.hw === null) {
			continue;
		}
		for (const binding of rt.bindings) {
			if (binding.target >= 0 && binding.target <= 13) {
				owned.add(binding.target);
			}
		}
	}
	return owned;
}

function programKey(program: SndhProgram): string {
	return JSON.stringify(program);
}

function encodeSong(compiled: Omit<SndhCompiled, 'data'>): Uint8Array {
	const writer = new BeWriter();
	const loopWord = compiled.loopFrame === null ? 0xffff : compiled.loopFrame;
	let used = 0;
	for (const timer of compiled.usedTimers) {
		used |= 1 << SNDH_TIMER_IDS.indexOf(timer);
	}
	writer.u16(compiled.frameCount);
	writer.u16(loopWord);
	writer.u16(used);
	writer.u16(0);
	const directoryAt = writer.bytes.length;
	writer.u32(0);

	const programOffsets: number[] = [];
	for (const program of compiled.programs) {
		writer.even();
		programOffsets.push(writer.bytes.length);
		if (program.kind === 'sample') {
			writer.u16(1);
			writer.u16(program.register);
			writer.u16(program.delay.count);
			writer.u16(program.delay.prescaler);
			writer.u32(program.bytes.length);
			writer.u32(program.loop < 0 ? 0xffffffff : program.loop);
			for (const value of program.bytes) {
				writer.u8(value);
			}
			writer.even();
			continue;
		}
		writer.u16(0);
		writer.u16(program.steps.length);
		writer.u32(program.loop < 0 ? 0xffffffff : program.loop);
		for (const step of program.steps) {
			writer.u8(step.count);
			writer.u8(step.prescaler);
			writer.u8(step.writes.length);
			writer.u8(0);
			for (let index = 0; index < SNDH_STEP_WRITES; index++) {
				const write = step.writes[index];
				writer.u8(write ? write.register : 0xff);
				writer.u8(write ? write.value : 0);
			}
		}
	}

	writer.even();
	const directory = writer.bytes.length;
	writer.patchU32(directoryAt, directory);
	const directorySlots = compiled.frames.length;
	for (let index = 0; index < directorySlots; index++) {
		writer.u32(0);
	}
	const frameAt: number[] = [];
	for (const frame of compiled.frames) {
		writer.even();
		frameAt.push(writer.bytes.length);
		writer.u16(frame.pairs.length);
		for (const byte of frame.pairs) {
			writer.u8(byte);
		}
		for (const command of frame.commands) {
			const hw = SNDH_TIMER_IDS.indexOf(command.timer) + 1;
			const kind = command.command === 'start' ? 1 : command.command === 'modulate' ? 2 : 3;
			writer.u8(hw);
			writer.u8(kind);
			writer.u32(command.command === 'stop' ? 0 : programOffsets[command.program]!);
		}
		writer.u8(0);
		writer.even();
	}
	for (let index = 0; index < frameAt.length; index++) {
		writer.patchU32(directory + index * 4, frameAt[index]!);
	}
	return Uint8Array.from(writer.bytes);
}

export function compileSndhSong(
	taym: Taym,
	registers: number[][],
	envelopeWrites: boolean[] = []
): SndhCompiled {
	const frameCount = taym.trak.frameCount;
	if (frameCount <= 0 || registers.length !== frameCount) {
		throw new Error('SNDH export has no frames');
	}
	const timerCount = taym.timers.length;
	if (taym.mods.length !== frameCount * timerCount) {
		throw new Error('SNDH timer commands do not cover every frame');
	}
	const chip = taym.chips[0];
	const chipHz = chip && chip.clockHz > 0 ? chip.clockHz : ATARI_ST_CHIP_FREQUENCY;
	const variant: AyChipVariant = chip?.variant === AY_VARIANT_YM ? 'YM' : 'AY';
	const interruptHz = Math.round(taym.trak.frameRateHz);
	const runtimes: Runtime[] = taym.timers.map(() => ({
		active: false,
		hw: null,
		base: 0,
		periods: null,
		bindings: []
	}));
	const free = [0, 1, 2];
	const programs: SndhProgram[] = [];
	const programIndex = new Map<string, number>();
	const frames: SndhFrame[] = [];
	const used = new Set<number>();
	const last = new Array<number | null>(14).fill(null);
	let previousOwned = new Set<number>();

	const intern = (
		rt: Runtime,
		timerIndex: number
	): number => {
		const timer = taym.timers[timerIndex]!;
		const program = buildProgram(rt, timer.clockMode, timer.clockDivider, chipHz, variant);
		if (program.kind === 'effect' && program.steps.length === 0) {
			throw new Error('SNDH timer effect has no steps');
		}
		if (program.kind === 'sample' && program.bytes.length === 0) {
			throw new Error('SNDH sample timer has no bytes');
		}
		const key = programKey(program);
		const existing = programIndex.get(key);
		if (existing !== undefined) {
			return existing;
		}
		const index = programs.length;
		programs.push(program);
		programIndex.set(key, index);
		return index;
	};

	for (let frame = 0; frame < frameCount; frame++) {
		const commands: SndhCommand[] = [];
		for (let timerIndex = 0; timerIndex < timerCount; timerIndex++) {
			const mod = taym.mods[frame * timerCount + timerIndex]!;
			const rt = runtimes[timerIndex]!;
			if (mod.command !== CMD_STOP) {
				continue;
			}
			if (rt.hw !== null) {
				commands.push({ timer: SNDH_TIMER_IDS[rt.hw]!, command: 'stop' });
				free.push(rt.hw);
				free.sort((left, right) => left - right);
				rt.hw = null;
			}
			rt.active = false;
			rt.bindings = [];
			rt.periods = null;
		}

		for (let timerIndex = 0; timerIndex < timerCount; timerIndex++) {
			const mod = taym.mods[frame * timerCount + timerIndex]!;
			const rt = runtimes[timerIndex]!;
			if (mod.command !== CMD_START && mod.command !== CMD_MODULATE) {
				continue;
			}
			const starting = mod.command === CMD_START || !rt.active || rt.hw === null;
			applyMod(taym, rt, mod, mod.command === CMD_START || !rt.active);
			if (rt.hw === null) {
				const hw = free.shift();
				if (hw === undefined) {
					throw new Error(
						`This song uses more than three Atari ST timers at once. SNDH keeps Timer C for the ${
							interruptHz > 0 ? interruptHz : 50
						} Hz replay and can only drive timer effects on timers A, B, and D.`
					);
				}
				rt.hw = hw;
			}
			used.add(rt.hw);
			rt.active = true;
			const program = intern(rt, timerIndex);
			commands.push({
				timer: SNDH_TIMER_IDS[rt.hw]!,
				command: starting ? 'start' : 'modulate',
				program
			});
		}

		const owned = ownedRegisters(runtimes);
		const row = registers[frame] ?? [];
		const pairs: number[] = [];
		for (let register = 0; register < 14; register++) {
			if (owned.has(register)) {
				continue;
			}
			const value = (row[register] ?? 0) & 0xff;
			const released = previousOwned.has(register);
			const retrigger = register === 13 && envelopeWrites[frame] === true;
			if (released || retrigger || last[register] !== value) {
				pairs.push(register, value);
				last[register] = value;
			}
		}
		previousOwned = owned;
		frames.push({ pairs, commands });
	}

	const loopRaw = taym.trak.loopFrame;
	const loopFrame = loopRaw === NO_LOOP || loopRaw >= frameCount ? null : loopRaw;
	const usedTimers = [...used].sort((left, right) => left - right).map((index) => SNDH_TIMER_IDS[index]!);
	const compiled = {
		interruptHz: interruptHz > 0 ? interruptHz : 50,
		frameCount,
		loopFrame,
		usedTimers,
		programs,
		frames
	};
	return { ...compiled, data: encodeSong(compiled) };
}
