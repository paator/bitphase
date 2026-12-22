import fs from 'node:fs';
import path from 'node:path';
import type { Project } from '@/lib/models/project';
import type { SequencePosition } from '@/lib/services/playback/sequence-clock';

const BLOCK_SAMPLES = 128;

interface WorkletMessage {
	type: string;
	chipIndex: number;
	patternOrderIndex: number;
}

interface PlaybackLane {
	state: {
		timeline: { currentPatternOrderIndex: number; currentRow: number; currentTick: number };
	};
	registerState: unknown;
	runSharedPlaybackQuantum(): void;
}

interface MixerProcessor {
	port: { onmessage(event: { data: unknown }): void };
	posted: WorkletMessage[];
	slots: PlaybackLane[];
	process(inputs: unknown[], outputs: Float32Array[][], parameters: unknown): boolean;
}

export interface PlayedTick extends SequencePosition {
	chipIndex: number;
	tick: number;
	registerState: unknown;
}

const processorClasses: (new () => MixerProcessor)[] = [];

export class MixerWorkletHarness {
	readonly played: PlayedTick[] = [];
	private readonly inbox: { block: number; data: object }[] = [];
	private block = 0;

	private constructor(
		private readonly processor: MixerProcessor,
		private readonly project: Project,
		private readonly replyDelayBlocks: readonly number[]
	) {}

	static async create(
		project: Project,
		replyDelayBlocks: readonly number[]
	): Promise<MixerWorkletHarness> {
		Object.assign(globalThis, {
			sampleRate: 44100,
			currentTime: 0,
			AudioWorkletProcessor: class {
				posted: WorkletMessage[] = [];
				port = { postMessage: (message: WorkletMessage) => this.posted.push(message) };
			},
			registerProcessor: (_name: string, value: new () => MixerProcessor) =>
				processorClasses.push(value)
		});
		// @ts-expect-error the worklet entry has no type declarations
		await import('../../public/audio/bitphase-audio-processor.js');
		const processor = new processorClasses[0]();
		const harness = new MixerWorkletHarness(processor, project, replyDelayBlocks);
		await harness.initialize();
		return harness;
	}

	send(chipIndex: number, data: object): void {
		this.processor.port.onmessage({ data: { ...data, chipIndex } });
	}

	play(positions: readonly (SequencePosition & { speed: number })[], loopTicks?: number): void {
		positions.forEach(({ orderIndex, row, speed }, chipIndex) =>
			this.send(chipIndex, {
				type: 'play_from_row',
				patternOrderIndex: orderIndex,
				row,
				speed,
				loopTicks
			})
		);
	}

	run(blocks: number): void {
		for (let end = this.block + blocks; this.block < end; this.block++) {
			for (const message of this.processor.posted.splice(0)) {
				if (message.type !== 'request_pattern') continue;
				this.inbox.push({
					block: this.block + this.replyDelayBlocks[message.chipIndex],
					data: this.patternReply(message)
				});
			}
			for (const reply of this.inbox.filter(({ block }) => block <= this.block)) {
				this.inbox.splice(this.inbox.indexOf(reply), 1);
				this.processor.port.onmessage({ data: reply.data });
			}
			const output = [new Float32Array(BLOCK_SAMPLES), new Float32Array(BLOCK_SAMPLES)];
			this.processor.process([], [output], {});
		}
	}

	private patternReply({ chipIndex, patternOrderIndex }: WorkletMessage): object {
		const song = this.project.songs[chipIndex];
		const id = song.sequence!.patternOrder[patternOrderIndex];
		return {
			type: 'set_pattern_data',
			chipIndex,
			patternOrderIndex,
			pattern: song.patterns.find((pattern) => pattern.id === id)
		};
	}

	private async initialize(): Promise<void> {
		const wasm = fs.readFileSync(path.join(process.cwd(), 'public/ay/ayumi.wasm'));
		for (const [chipIndex, song] of this.project.songs.entries()) {
			this.send(chipIndex, { type: 'init', slotKind: 'ayumi', wasmBuffer: wasm });
			const slot = this.processor.slots[chipIndex];
			while (
				!this.processor.posted.some(
					(m) => m.type === 'slot_ready' && m.chipIndex === chipIndex
				)
			) {
				await new Promise((resolve) => setTimeout(resolve, 1));
			}
			this.send(chipIndex, { type: 'update_int_frequency', intFrequency: 50 });
			this.send(chipIndex, { type: 'update_pt3_mode', pt3Mode: true });
			this.send(chipIndex, { type: 'init_tuning_table', tuningTable: song.tuningTable });
			this.send(chipIndex, { type: 'init_tables', tables: this.project.tables });
			this.send(chipIndex, {
				type: 'init_instruments',
				instruments: this.project.instruments
			});
			this.send(chipIndex, {
				type: 'update_order',
				order: song.sequence!.patternOrder,
				loopPointId: song.sequence!.loopPointId,
				independent: true
			});
			const runQuantum = slot.runSharedPlaybackQuantum.bind(slot);
			slot.runSharedPlaybackQuantum = () => {
				const { currentPatternOrderIndex, currentRow, currentTick } = slot.state.timeline;
				runQuantum();
				this.played.push({
					chipIndex,
					orderIndex: currentPatternOrderIndex,
					row: currentRow,
					tick: currentTick,
					registerState: slot.registerState
				});
			};
		}
	}
}
