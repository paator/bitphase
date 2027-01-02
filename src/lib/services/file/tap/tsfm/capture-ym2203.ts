import type { Project } from '../../../../models/project';
import { YM2203_FM_SCOPE } from '../../../../chips/ym2203/schema';
import type { SongCaptureResult } from '../../ay/psg-export';
import { resolveLoopFrame } from '../../loop-frame';
import { Ym2203FmVgmCodec, Ym2203SsgVgmCodec } from '../../vgm/chips/ym2203-vgm-codec';
import { vgmCodecScope } from '../../vgm/vgm-chip-codec';
import { samplesPerInterrupt } from '../../vgm/vgm-encoder';
import {
	captureVgmProject,
	capturesFor,
	type VgmProjectCapture,
	type VgmProjectCaptureOptions
} from '../../vgm/vgm-shared-capture';
import type { RegisterWrite, Ym2203Frame } from './ym2203-frame';

export const TSFM_CHIP_COUNT = 2;

const FM_CODEC = new Ym2203FmVgmCodec();
const SSG_CODEC = new Ym2203SsgVgmCodec();
const COMMAND_BYTES = 3;

type FmCapture = ReturnType<typeof FM_CODEC.createCaptureLane>['result'];

export interface TsfmCapture {
	chips: Ym2203Frame[][];
	loopFrame: number;
}

export function ym2203Count({ songs }: Project): number {
	return songs.filter(({ settingsScope }) => settingsScope === YM2203_FM_SCOPE).length;
}

function registerWrites(commands: readonly number[]): RegisterWrite[] {
	return Array.from({ length: commands.length / COMMAND_BYTES }, (_, index) => ({
		register: commands[index * COMMAND_BYTES + 1]!,
		value: commands[index * COMMAND_BYTES + 2]!
	}));
}

function chipFrames(fm: FmCapture, ssg: SongCaptureResult, samplesPerFrame: number): Ym2203Frame[] {
	const stream = FM_CODEC.createStream([fm]);
	return ssg.frames.map(({ registers, writeEnvelopeShape }, index) => {
		const frameStart = index * samplesPerFrame;
		const commands: number[] = [];
		for (const event of stream.frameEvents(index, frameStart, frameStart + samplesPerFrame)) {
			event.write(commands);
		}
		return {
			fmWrites: registerWrites(commands),
			ssgRegisters: registers,
			restartsEnvelope: writeEnvelopeShape === true
		};
	});
}

function loopFrameOf(project: Project, captured: VgmProjectCapture): number {
	const { loopFrame, orderIndices, songEnded } = captured;
	const orderLength = (project.patternOrder || [0]).length;
	return (
		loopFrame ??
		resolveLoopFrame(orderIndices, project.loopPointId, orderLength, songEnded) ??
		0
	);
}

export async function captureYm2203Chips(
	project: Project,
	options?: VgmProjectCaptureOptions
): Promise<TsfmCapture> {
	const selections = [FM_CODEC, SSG_CODEC].map((codec) => ({
		codec,
		songIndices: project.songs.flatMap(({ settingsScope }, index) =>
			settingsScope === vgmCodecScope(codec) ? [index] : []
		)
	}));
	const captured = await captureVgmProject(project, selections, options);
	const ssgCaptures = capturesFor(captured, SSG_CODEC);
	const samplesPerFrame = samplesPerInterrupt(captured.interruptFrequency);
	return {
		chips: capturesFor(captured, FM_CODEC).map((fm, index) =>
			chipFrames(fm, ssgCaptures[index]!, samplesPerFrame)
		),
		loopFrame: loopFrameOf(project, captured)
	};
}
