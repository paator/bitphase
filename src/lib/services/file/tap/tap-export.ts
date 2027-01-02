import type { Project } from '../../../models/project';
import { splitChipParts } from '../split-chip-parts';
import { projectForSong } from '../../playback/project-sequences';
import { downloadFile, sanitizeFilename } from '../../../utils/file-download';
import {
	captureSharedAyRegisterFrames,
	encodePSG,
	listAySongIndices,
	loadPsgExportModules,
	type SongCaptureResult
} from '../ay/psg-export';
import { AY_FORMAT_CHIP_TYPE } from '../ay/ay-export-utils';
import { chipCount, type ChipConfiguration } from '../chip-configuration';
import { resolveLoopFrame } from '../loop-frame';
import { buildTaymFromCapture } from '../taym/taym-builder';
import { buildTaymMetadata } from '../taym/taym-metadata';
import { buildAymaxTap, buildPsgTap, buildTsfmTap } from './build-tap';
import type { TapExportSettings } from './tap-settings';
import { captureYm2203Chips, TSFM_CHIP_COUNT, ym2203Count } from './tsfm/capture-ym2203';

export function canExportTap(config: ChipConfiguration): boolean {
	return chipCount(config, AY_FORMAT_CHIP_TYPE) >= 1;
}

export async function exportToTap(
	source: Project,
	settings: TapExportSettings,
	onProgress?: (progress: number, message: string) => void,
	abortSignal?: AbortSignal
): Promise<void> {
	onProgress?.(0, 'Preparing TAP export...');
	if (abortSignal?.aborted) throw new Error('Export cancelled');
	const project = splitChipParts(source);
	const name = sanitizeFilename(project.name || 'export');
	const headerName = (project.name || 'tune').slice(0, 10);
	const buildFile = settings.player === 'tsfm' ? tsfmTap : ayTap;
	const file = await buildFile(project, settings, headerName || name, onProgress, abortSignal);
	onProgress?.(96, 'Saving TAP...');
	await downloadFile(new Blob([file], { type: 'application/octet-stream' }), `${name}.tap`);
	onProgress?.(100, 'TAP export complete');
}

async function tsfmTap(
	project: Project,
	settings: TapExportSettings,
	name: string,
	onProgress?: (progress: number, message: string) => void,
	abortSignal?: AbortSignal
): Promise<Uint8Array> {
	const count = ym2203Count(project);
	if (count === 0) throw new Error('Project has no YM2203 chips to export');
	if (count > TSFM_CHIP_COUNT) throw new Error('A TurboSound FM tape holds at most two YM2203 chips');
	const capture = await captureYm2203Chips(project, { onProgress, abortSignal });
	onProgress?.(90, 'Packing registers...');
	return buildTsfmTap(capture, settings, name);
}

async function ayTap(
	project: Project,
	settings: TapExportSettings,
	name: string,
	onProgress?: (progress: number, message: string) => void,
	abortSignal?: AbortSignal
): Promise<Uint8Array> {
	const songIndices = listAySongIndices(project);
	if (songIndices.length === 0) throw new Error('Project has no AY chips to export');
	if (settings.player === 'aymax' && songIndices.length !== 1) {
		throw new Error('AYMax plays one AY chip');
	}
	if (settings.player === 'psg' && songIndices.length > 2) {
		throw new Error('A PSG tape holds at most two AY chips (TurboSound)');
	}
	const indices = settings.player === 'psg' ? songIndices.slice(0, 2) : songIndices.slice(0, 1);
	onProgress?.(8, 'Loading processor modules...');
	const { modules } = await loadPsgExportModules({
		captureDigiSamples: settings.player === 'aymax'
	});
	onProgress?.(12, 'Capturing registers...');
	const captures = await captureSharedAyRegisterFrames(project, indices, {
		modules,
		onProgress,
		abortSignal,
		captureDigiSamples: settings.player === 'aymax'
	});
	return settings.player === 'psg'
		? psgTap(project, captures, settings, name)
		: tapForSong(project, indices[0]!, captures[0]!, settings, name);
}

function psgTap(project: Project, captures: SongCaptureResult[], settings: TapExportSettings, name: string): Uint8Array {
	const aligned = alignRegisterFrames(captures.map((capture) => capture.frames.map((frame) => frame.registers)));
	const streams = aligned.map((frames) => new Uint8Array(encodePSG(frames)));
	const loopFrame = settings.loop ? psgLoopFrame(project, captures[0]!) : 0;
	return buildPsgTap(streams[0]!, settings, name, streams[1], loopFrame);
}

function psgLoopFrame(project: Project, capture: SongCaptureResult): number {
	return (
		capture.loopFrame ??
		resolveLoopFrame(
			capture.orderIndices,
			project.loopPointId,
			(project.patternOrder || [0]).length,
			capture.songEnded
		) ?? 0
	);
}

function alignRegisterFrames(groups: number[][][]): number[][][] {
	const length = Math.max(...groups.map((group) => group.length));
	return groups.map((group) => {
		if (group.length === 0) throw new Error('Song is empty');
		const frames = group.map((frame) => frame.slice());
		const last = frames[frames.length - 1]!;
		while (frames.length < length) frames.push(last.slice());
		return frames;
	});
}

function tapForSong(
	sourceProject: Project,
	songIndex: number,
	capture: SongCaptureResult,
	settings: TapExportSettings,
	name: string
): Uint8Array {
	const project = projectForSong(sourceProject, songIndex);
	const song = project.songs[songIndex];
	const loopFrame =
		capture.loopFrame ??
		resolveLoopFrame(
			capture.orderIndices,
			project.loopPointId,
			(project.patternOrder || [0]).length,
			capture.songEnded
		);
	const taym = buildTaymFromCapture(capture, {
		metadata: song ? buildTaymMetadata(project, song) : undefined,
		loopFrame: loopFrame ?? undefined
	});
	return buildAymaxTap(taym, settings, name, loopFrame ?? 0);
}
