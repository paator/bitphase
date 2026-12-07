import type { Actn, Lane, Mods, Taym } from '../../taym/model';
import {
	AY_AMP_REGS,
	CLOCK_ABS_RATE_HZ,
	CMD_EMPTY,
	CMD_MODULATE,
	CMD_START,
	CMD_STOP,
	fromFix16,
	NO_LOOP,
	SRC_BIND_LANE,
	SRC_INLINE_VALUE,
	TGT_SAMPLE_AMPLITUDE,
	TLAN_NONE,
	TLAN_UNCHANGED,
	TM_RELATIVE,
	VT_U16,
	VT_U32,
	VT_U8
} from '../../taym/spec';
import {
	AY_REG_MASKS,
	combineAmpCode,
	controlWord,
	cookDdsSampleRate,
	cookWavetableRate,
	CPU_HZ,
	dacTable,
	DDS_SAMPLE_HZ,
	eventBytes,
	ampFullScale,
	MIN_WAVETABLE_ITEMS,
	padDdsSampleCodes,
	parsePsg,
	QUANT_HZ,
	QUANT_T,
	R13,
	R13_NO_WRITE,
	recordBytes,
	SampleTable,
	upsampleSampleCodes,
	validateSampleRate,
	WavetableTable
} from './assets';
import { concatBytes } from '../binary';

const EV_EMPTY = 0;
const EV_START = 1;
const EV_MODIFY = 2;
const EV_STOP = 3;
const K_COUNTDOWN = 0;
const K_DDS_DUTY = 1;
const K_DDS_EDGE = 2;
const K_SAMPLE = 3;
const K_WAVETABLE = 4;
const K_DDS_SAMPLE = 5;
const MAX_TIMER_RELOAD = 0x7fff;
const VOLUME_TARGETS = new Set([8, 9, 10]);
const SAMPLE_KERNELS = new Set([K_SAMPLE, K_DDS_SAMPLE]);

export interface AymaxStreams {
	psg: Uint8Array;
	events: Uint8Array;
	samples: number[][];
	wavetables: Uint8Array[];
}

interface Cooked {
	valueB: number;
	timer: number;
	duty: number;
	clamped: boolean;
}

class KernelMap {
	constructor(
		readonly kernel: number,
		readonly target: number,
		readonly valueA: number,
		readonly valueB: number,
		readonly chainLength: number
	) {}

	identity(slot: number): string {
		const variant =
			this.kernel === K_SAMPLE || this.kernel === K_DDS_SAMPLE ? this.valueB : this.chainLength;
		return `${slot}:${this.kernel}:${this.target}:${variant}`;
	}

	cook(freqs: readonly number[], frame: number): Cooked {
		if (this.kernel === K_DDS_EDGE || this.kernel === K_DDS_DUTY) {
			const cooked = cookDdsEdge(freqs);
			return { valueB: this.valueB, timer: cooked.increment, duty: cooked.duty, clamped: false };
		}
		if (this.kernel === K_COUNTDOWN) {
			const cooked = cookCountdown(freqs[0] ?? 0);
			return { valueB: this.valueB, timer: cooked.timer, duty: 0, clamped: cooked.clamped };
		}
		if (this.kernel === K_SAMPLE) return { valueB: this.valueB, timer: 1, duty: 0, clamped: false };
		if (this.kernel === K_DDS_SAMPLE) {
			return {
				valueB: this.valueB,
				timer: cookDdsSampleRate(this.rate, frame),
				duty: 0,
				clamped: false
			};
		}
		return {
			valueB: this.valueB,
			timer: cookWavetableRate(freqs, this.chainLength, `frame ${frame}`),
			duty: 0,
			clamped: false
		};
	}

	rate = 0;
	stopFrames = 0;
}

interface SourceLane {
	target: number;
	values: number[];
	loopIndex: number;
}

interface Binding {
	kernel: KernelMap;
	lanes: SourceLane[];
	frequencies: number[];
	sourceLanes: SourceLane[];
	fixedRegisters: Map<number, number>;
	isNew: boolean;
	stopFrame: number | null;
	sampleEnd: number | null;
	bakedModulates: boolean;
	baseTimerValue: number;
	timerLaneRef: number | null;
}

interface Player {
	kernel: KernelMap | null;
	identity: string | null;
	valueA: number | null;
	valueB: number | null;
	duty: number | null;
	timer: number | null;
}

function isClose(left: number, right: number): boolean {
	return Math.abs(left - right) <= 1e-6 + 1e-6 * Math.max(Math.abs(left), Math.abs(right));
}

function poolFor(taym: Taym, valueType: number): number[] {
	if (valueType === VT_U8) return taym.vu08;
	if (valueType === VT_U16) return taym.vu16;
	if (valueType === VT_U32) return taym.vu32;
	return taym.vu08;
}

function laneValues(taym: Taym, lane: Lane): number[] {
	const pool = poolFor(taym, lane.valueType);
	return pool.slice(lane.valueOffset, lane.valueOffset + lane.length);
}

function maskedValues(taym: Taym, lane: Lane, target: number): number[] {
	const mask = AY_REG_MASKS[target] ?? 0xff;
	return laneValues(taym, lane).map((value) => value & mask);
}

function actionsOf(taym: Taym, mod: Mods): Actn[] {
	return taym.actions.slice(mod.firstAction, mod.firstAction + mod.actionCount);
}

function timerFreqs(taym: Taym, timerIndex: number, timerLaneRef: number | null, baseTimerValue: number): number[] {
	const timer = taym.timers[timerIndex]!;
	const chip = taym.chips[timer.chipIndex]!;
	const base =
		timer.clockMode === CLOCK_ABS_RATE_HZ
			? fromFix16(baseTimerValue)
			: timer.clockDivider * baseTimerValue
				? chip.clockHz / (timer.clockDivider * baseTimerValue)
				: 0;
	if (timerLaneRef === null) return [base];
	const tlan = taym.tlanes[timerLaneRef]!;
	const values = taym.vu32.slice(tlan.valueOffset, tlan.valueOffset + tlan.length);
	if (tlan.timingMode === TM_RELATIVE) return values.map((value) => base * fromFix16(value));
	if (timer.clockMode === CLOCK_ABS_RATE_HZ) return values.map((value) => fromFix16(value));
	return values.map((value) => (value ? chip.clockHz / (timer.clockDivider * value) : base));
}

function cookDdsEdge(freqs: readonly number[]): { increment: number; duty: number } {
	if (!freqs.length || freqs[0]! <= 0) return { increment: 0, duty: 128 };
	const periodA = CPU_HZ / freqs[0]!;
	const periodB = freqs.length > 1 && freqs[1]! > 0 ? CPU_HZ / freqs[1]! : periodA;
	const cycle = periodA + periodB;
	return {
		increment: Math.max(1, Math.min(Math.round((65536 * QUANT_T) / cycle), 0xffff)),
		duty: Math.max(1, Math.min(Math.round((periodA / cycle) * 256), 255))
	};
}

function cookCountdown(freq: number): { timer: number; clamped: boolean } {
	if (freq <= 0) return { timer: 0, clamped: false };
	let timer = Math.round((Math.round(CPU_HZ / freq) - QUANT_T) / 2);
	const clamped = !(timer >= 1 && timer <= MAX_TIMER_RELOAD);
	if (clamped) timer = Math.max(1, Math.min(timer, MAX_TIMER_RELOAD));
	return { timer, clamped };
}

function splitToneLanes(lanes: SourceLane[]): { lanes: SourceLane[]; fixed: Map<number, number> } {
	if (lanes.length !== 2) return { lanes, fixed: new Map() };
	const byTarget = new Map(lanes.map((lane) => [lane.target, lane]));
	for (const low of [0, 2, 4]) {
		const high = low + 1;
		if (byTarget.size !== 2 || !byTarget.has(low) || !byTarget.has(high)) continue;
		const lowLane = byTarget.get(low)!;
		const highLane = byTarget.get(high)!;
		if (
			lowLane.values.length === 0 ||
			highLane.values.length === 0 ||
			lowLane.values.length !== highLane.values.length ||
			lowLane.loopIndex !== highLane.loopIndex
		) {
			return { lanes, fixed: new Map() };
		}
		return {
			lanes: [lowLane],
			fixed: new Map([
				[low, lowLane.values[0]!],
				[high, highLane.values[0]!]
			])
		};
	}
	return { lanes, fixed: new Map() };
}

function classify(
	lanes: SourceLane[],
	freqs: number[],
	samples: SampleTable,
	wavetables: WavetableTable,
	frameRate: number,
	where: string
): KernelMap | null {
	if (lanes.length !== 1) {
		throw new Error(`${where}: expected one target register, got ${lanes.map((lane) => lane.target).join(',')}`);
	}
	const lane = lanes[0]!;
	if (lane.loopIndex === NO_LOOP && VOLUME_TARGETS.has(lane.target)) {
		const rate = freqs[0] ?? 0;
		validateSampleRate(rate, where);
		if (rate <= DDS_SAMPLE_HZ) {
			const padded = padDdsSampleCodes(lane.values, rate, frameRate);
			const kernel = new KernelMap(K_DDS_SAMPLE, lane.target, 0, samples.intern(padded.codes), padded.codes.length);
			kernel.rate = rate;
			kernel.stopFrames = padded.stopFrames;
			return kernel;
		}
		const codes = upsampleSampleCodes(lane.values, rate, QUANT_HZ);
		return new KernelMap(K_SAMPLE, lane.target, 0, samples.intern(codes), codes.length);
	}
	if (lane.values.length >= MIN_WAVETABLE_ITEMS) {
		if (lane.target === R13) {
			throw new Error(`${where}: R13 loop longer than two (${lane.values.length} items)`);
		}
		if (lane.loopIndex !== 0) {
			throw new Error(`${where}: wavetable loop must start at item 0 (got ${lane.loopIndex})`);
		}
		const index = wavetables.intern(lane.values, freqs, where);
		return new KernelMap(K_WAVETABLE, lane.target, lane.values[0]!, index, lane.values.length);
	}
	const equal = freqs.length <= 1 || isClose(freqs[0]!, freqs[1]!);
	const kernel = equal ? K_COUNTDOWN : lane.target === R13 ? K_DDS_EDGE : K_DDS_DUTY;
	const valueB = lane.values.length > 1 ? lane.values[1]! : lane.values[0]!;
	return new KernelMap(kernel, lane.target, lane.values[0] ?? 0, valueB, lane.values.length || 1);
}

function nextSampleCommand(taym: Taym, timerIndex: number, startFrame: number): number {
	const timerCount = taym.timers.length;
	for (let frame = startFrame + 1; frame < taym.trak.frameCount; frame++) {
		const command = taym.mods[frame * timerCount + timerIndex]!.command;
		if (command === CMD_START || command === CMD_STOP) return frame;
	}
	return taym.trak.frameCount;
}

function sampleAndVolume(actions: readonly Actn[]): { sample: Actn[]; volume: Actn[] } {
	return {
		sample: actions.filter(
			(action) => action.targetId === TGT_SAMPLE_AMPLITUDE && action.sourceMode === SRC_BIND_LANE
		),
		volume: actions.filter((action) => AY_AMP_REGS.includes(action.targetId))
	};
}

function virtualSampleLane(
	taym: Taym,
	timerIndex: number,
	startFrame: number,
	startMod: Mods,
	frequencies: number[],
	frameRate: number
): { lane: SourceLane; end: number; baked: boolean } {
	const where = `frame ${startFrame} timer ${timerIndex}`;
	const { sample, volume } = sampleAndVolume(actionsOf(taym, startMod));
	if (sample.length !== 1 || volume.length !== 1) {
		throw new Error(`${where}: sample amplitude requires one bound 0x80 lane and one paired R8/R9/R10`);
	}
	const sampleAction = sample[0]!;
	const volumeAction = volume[0]!;
	if (volumeAction.sourceMode !== SRC_INLINE_VALUE) throw new Error(`${where}: AYMax requires an inline sample volume`);
	if (frequencies.length !== 1 || frequencies[0]! <= 0) throw new Error(`${where}: AYMax requires a fixed sample rate`);
	const lane = taym.lanes[sampleAction.operand]!;
	const source = laneValues(taym, lane);
	const rate = frequencies[0]!;
	const endFrame = nextSampleCommand(taym, timerIndex, startFrame);
	const sourceCount = Math.ceil(((endFrame - startFrame) * rate) / frameRate);
	let values: number[];
	if (sourceCount <= source.length || lane.loopIndex === NO_LOOP) values = source.slice(0, sourceCount);
	else {
		values = source.slice(0, lane.loopIndex);
		const cycle = source.slice(lane.loopIndex);
		if (cycle.length === 0) throw new Error(`${where}: empty sample loop`);
		while (values.length < sourceCount) values.push(...cycle.slice(0, sourceCount - values.length));
	}
	const volumeChanges: Array<[number, number]> = [[0, volumeAction.operand]];
	const timerCount = taym.timers.length;
	for (let frame = startFrame + 1; frame < endFrame; frame++) {
		const modulation = taym.mods[frame * timerCount + timerIndex]!;
		if (modulation.command !== CMD_MODULATE) continue;
		if (modulation.timerLaneRef !== TLAN_UNCHANGED) {
			throw new Error(`frame ${frame} timer ${timerIndex}: sample rate MODULATE is unsupported`);
		}
		const changed = sampleAndVolume(actionsOf(taym, modulation));
		if (
			changed.sample.length !== 1 ||
			changed.sample[0]!.operand !== sampleAction.operand ||
			changed.volume.length !== 1 ||
			changed.volume[0]!.targetId !== volumeAction.targetId ||
			changed.volume[0]!.sourceMode !== SRC_INLINE_VALUE
		) {
			throw new Error(`frame ${frame} timer ${timerIndex}: sample MODULATE must keep the lane and paired volume register`);
		}
		volumeChanges.push([
			Math.ceil(((frame - startFrame) * rate) / frameRate),
			changed.volume[0]!.operand
		]);
	}
	const chip = taym.chips[taym.timers[timerIndex]!.chipIndex]!;
	const table = dacTable(chip.variant);
	const fullScale = ampFullScale(lane.valueType);
	let change = 0;
	const codes = values.map((amplitude, index) => {
		while (change + 1 < volumeChanges.length && index >= volumeChanges[change + 1]![0]) change += 1;
		return combineAmpCode(table, volumeChanges[change]![1], amplitude, fullScale);
	});
	return {
		lane: { target: volumeAction.targetId, values: codes, loopIndex: NO_LOOP },
		end: endFrame,
		baked: volumeChanges.length > 1
	};
}

function resolveStart(
	taym: Taym,
	timerIndex: number,
	frame: number,
	startMod: Mods,
	frameRate: number
): { lanes: SourceLane[]; frequencies: number[]; sampleEnd: number | null; baked: boolean } | null {
	const actions = actionsOf(taym, startMod);
	const timerLaneRef =
		startMod.timerLaneRef === TLAN_NONE || startMod.timerLaneRef === TLAN_UNCHANGED
			? null
			: startMod.timerLaneRef;
	const frequencies = timerFreqs(taym, timerIndex, timerLaneRef, startMod.baseTimerValue);
	if (actions.some((action) => action.targetId === TGT_SAMPLE_AMPLITUDE)) {
		const sample = virtualSampleLane(taym, timerIndex, frame, startMod, frequencies, frameRate);
		return { lanes: [sample.lane], frequencies, sampleEnd: sample.end, baked: sample.baked };
	}
	const lanes: SourceLane[] = [];
	for (const action of actions) {
		if (action.sourceMode !== SRC_BIND_LANE) continue;
		const lane = taym.lanes[action.operand]!;
		lanes.push({
			target: action.targetId,
			values: maskedValues(taym, lane, action.targetId),
			loopIndex: lane.loopIndex
		});
	}
	if (lanes.length === 0) return null;
	return { lanes, frequencies, sampleEnd: null, baked: false };
}

function createBinding(
	taym: Taym,
	timerIndex: number,
	frame: number,
	startMod: Mods,
	samples: SampleTable,
	wavetables: WavetableTable
): Binding | null {
	const decoded = resolveStart(taym, timerIndex, frame, startMod, taym.trak.frameRateHz);
	if (!decoded) return null;
	const split = splitToneLanes(decoded.lanes);
	const kernel = classify(
		split.lanes,
		decoded.frequencies,
		samples,
		wavetables,
		taym.trak.frameRateHz,
		`frame ${frame} timer ${timerIndex}`
	);
	if (!kernel) return null;
	let stopFrame: number | null = null;
	if (kernel.kernel === K_DDS_SAMPLE) {
		stopFrame = frame + kernel.stopFrames;
		if (decoded.sampleEnd !== null) stopFrame = Math.min(stopFrame, decoded.sampleEnd);
	}
	return {
		kernel,
		lanes: split.lanes,
		frequencies: decoded.frequencies,
		sourceLanes: decoded.lanes,
		fixedRegisters: split.fixed,
		isNew: true,
		stopFrame,
		sampleEnd: decoded.sampleEnd,
		bakedModulates: decoded.baked,
		baseTimerValue: startMod.baseTimerValue,
		timerLaneRef: startMod.timerLaneRef === TLAN_NONE ? null : startMod.timerLaneRef
	};
}

function updateModulation(
	taym: Taym,
	timerIndex: number,
	frame: number,
	modulation: Mods,
	binding: Binding,
	samples: SampleTable,
	wavetables: WavetableTable
): void {
	const where = `frame ${frame} timer ${timerIndex}`;
	if (SAMPLE_KERNELS.has(binding.kernel.kernel) && binding.bakedModulates) {
		binding.isNew = false;
		return;
	}
	if (SAMPLE_KERNELS.has(binding.kernel.kernel)) {
		throw new Error(`${where}: sample MODULATE is malformed`);
	}
	if (modulation.actionCount) {
		const lanes = new Map(binding.sourceLanes.map((lane) => [lane.target, lane]));
		for (const action of actionsOf(taym, modulation)) {
			const existing = lanes.get(action.targetId);
			if (!existing || action.sourceMode !== SRC_BIND_LANE) {
				throw new Error(`${where}: unsupported MODULATE source for target ${action.targetId}`);
			}
			const lane = taym.lanes[action.operand]!;
			const values = maskedValues(taym, lane, action.targetId);
			if (values.length !== existing.values.length || lane.loopIndex !== existing.loopIndex) {
				throw new Error(`${where}: MODULATE changes lane shape`);
			}
			lanes.set(action.targetId, { target: action.targetId, values, loopIndex: lane.loopIndex });
		}
		binding.sourceLanes = binding.sourceLanes.map((lane) => lanes.get(lane.target)!);
		const split = splitToneLanes(binding.sourceLanes);
		binding.lanes = split.lanes;
		binding.fixedRegisters = split.fixed;
	}
	let baseTimerValue = modulation.baseTimerValue || binding.baseTimerValue;
	let timerLaneRef = binding.timerLaneRef;
	if (modulation.timerLaneRef === TLAN_NONE) timerLaneRef = null;
	else if (modulation.timerLaneRef !== TLAN_UNCHANGED) timerLaneRef = modulation.timerLaneRef;
	binding.frequencies = timerFreqs(taym, timerIndex, timerLaneRef, baseTimerValue);
	binding.baseTimerValue = baseTimerValue;
	binding.timerLaneRef = timerLaneRef;
	const needsClassification =
		binding.kernel.kernel === K_WAVETABLE ||
		(binding.kernel.kernel === K_COUNTDOWN && !isClose(binding.frequencies[0] ?? 0, binding.frequencies[1] ?? binding.frequencies[0] ?? 0));
	if (needsClassification) {
		const kernel = classify(
			binding.lanes,
			binding.frequencies,
			samples,
			wavetables,
			taym.trak.frameRateHz,
			where
		);
		if (!kernel) throw new Error(`${where}: unsupported MODULATE mapping`);
		binding.kernel = kernel;
	} else {
		const values = binding.lanes[0]?.values ?? [binding.kernel.valueA];
		const valueB = values.length > 1 ? values[1]! : values[0]!;
		const kernel = new KernelMap(binding.kernel.kernel, binding.kernel.target, values[0] ?? 0, valueB, values.length || 1);
		kernel.rate = binding.kernel.rate;
		kernel.stopFrames = binding.kernel.stopFrames;
		binding.kernel = kernel;
	}
	binding.isNew = false;
}

export function convertTaym(taym: Taym): AymaxStreams {
	const psgBytes = taym.frameData.PSG0;
	if (!psgBytes) throw new Error('TAYM has no PSG0 frame-data chunk');
	const frames = parsePsg(psgBytes);
	const frameCount = Math.min(taym.trak.frameCount, frames.length);
	const samples = new SampleTable();
	const wavetables = new WavetableTable();
	const bindings: Array<Binding | null> = taym.timers.map(() => null);
	const player: Player = { kernel: null, identity: null, valueA: null, valueB: null, duty: null, timer: null };
	let stickyShape: number | null = null;
	let queuedShape: number | null = null;
	let wasEnabled = false;
	let wasOwned = false;
	const records: Uint8Array[] = [];
	const events: Uint8Array[] = [];
	const timerCount = taym.timers.length;

	for (let frame = 0; frame < frameCount; frame++) {
		const registers = frames[frame]!.slice();
		const sourceShape = registers[R13] === R13_NO_WRITE ? null : registers[R13]! & 0x0f;
		for (let timerIndex = 0; timerIndex < timerCount; timerIndex++) {
			const mod = taym.mods[frame * timerCount + timerIndex]!;
			const binding = bindings[timerIndex];
			if (mod.command === CMD_EMPTY) {
				if (binding && binding.kernel.kernel === K_DDS_SAMPLE && (binding.stopFrame ?? 0) <= frame) {
					bindings[timerIndex] = null;
				}
			} else if (mod.command === CMD_STOP) bindings[timerIndex] = null;
			else if (mod.command === CMD_START) {
				bindings[timerIndex] = createBinding(taym, timerIndex, frame, mod, samples, wavetables);
			} else if (mod.command === CMD_MODULATE && binding) {
				updateModulation(taym, timerIndex, frame, mod, binding, samples, wavetables);
			}
		}
		const active = bindings.flatMap((binding, index) => (binding ? [index] : []));
		if (active.length > 1) {
			throw new Error(`frame ${frame}: ${active.length} timers are active; AYMax plays one timer at a time`);
		}
		const slot = active[0];
		let event = EV_EMPTY;
		if (slot === undefined) {
			event = player.kernel ? EV_STOP : EV_EMPTY;
			player.kernel = null;
			player.identity = null;
			player.valueA = null;
		} else {
			const binding = bindings[slot]!;
			const identity = binding.kernel.identity(slot);
			const start = binding.isNew || !player.kernel || identity !== player.identity;
			const valueA = SAMPLE_KERNELS.has(binding.kernel.kernel)
				? 0
				: binding.kernel.valueA & (AY_REG_MASKS[binding.kernel.target] ?? 0xff);
			const cooked = binding.kernel.cook(binding.frequencies, frame);
			const changed =
				!SAMPLE_KERNELS.has(binding.kernel.kernel) &&
				(valueA !== player.valueA ||
					cooked.valueB !== player.valueB ||
					cooked.duty !== player.duty ||
					cooked.timer !== player.timer);
			player.kernel = binding.kernel;
			player.identity = identity;
			player.valueA = valueA;
			player.valueB = cooked.valueB;
			player.duty = cooked.duty;
			player.timer = cooked.timer;
			binding.isNew = false;
			event = start ? EV_START : changed ? EV_MODIFY : EV_EMPTY;
		}
		const kernel = player.kernel;
		if (kernel && slot !== undefined) {
			for (const [register, value] of bindings[slot]!.fixedRegisters) registers[register] = value;
			registers[kernel.target] = player.valueA ?? 0;
		}
		if (sourceShape !== null) stickyShape = sourceShape;
		const owned = kernel?.target === R13;
		const suppressed = owned || (event === EV_START && wasOwned);
		if (sourceShape !== null) queuedShape = suppressed ? sourceShape : null;
		const envelopeEnabled = ((registers[8]! | registers[9]! | registers[10]!) & 0x10) !== 0;
		if (!suppressed && registers[R13] === R13_NO_WRITE && stickyShape !== null) {
			if (queuedShape !== null) {
				registers[R13] = queuedShape;
				queuedShape = null;
			} else if (wasOwned || (!wasEnabled && envelopeEnabled)) registers[R13] = stickyShape;
		}
		wasEnabled = envelopeEnabled;
		wasOwned = owned === true;
		const isEntry = event === EV_START || event === EV_MODIFY;
		const control = isEntry
			? controlWord(event, kernel?.kernel ?? 0, kernel?.target ?? 0)
			: controlWord(event === EV_STOP ? EV_STOP : EV_EMPTY);
		records.push(recordBytes(registers, control));
		if (isEntry) events.push(eventBytes(player.valueB ?? 0, player.duty ?? 0, player.timer ?? 0));
	}
	for (const binding of bindings) {
		if (
			binding &&
			binding.kernel.kernel === K_DDS_SAMPLE &&
			(binding.stopFrame ?? 0) >= frameCount &&
			binding.sampleEnd !== frameCount
		) {
			throw new Error(`frame range ends before DDS-SAMPLE STOP at frame ${binding.stopFrame}`);
		}
	}
	return {
		psg: concatBytes(records),
		events: concatBytes(events),
		samples: samples.list(),
		wavetables: wavetables.list()
	};
}
