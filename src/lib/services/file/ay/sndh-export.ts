import type { Project } from '../../../models/project';
import { downloadFile, sanitizeFilename } from '../../../utils/file-download';
import { AY_FORMAT_CHIP_TYPE } from './ay-export-utils';
import { DEFAULT_CHIP_TYPE } from '../../../chips/chip-registration';
import { chipCount, type ChipConfiguration } from '../chip-configuration';
import { captureSongRegisterFrames, resolveSingleAySongIndex } from './psg-export';
import { buildTaymFromCapture } from '../taym/taym-builder';
import { resolveLoopFrame } from '../loop-frame';
import { compileSndhSong } from './sndh-program';
import { linkSndh } from './sndh-player';

export function canExportSndh(config: ChipConfiguration): boolean {
	return chipCount(config, AY_FORMAT_CHIP_TYPE) === 1;
}

export async function generateSndhBuffer(
	project: Project,
	songIndex: number = 0,
	abortSignal?: AbortSignal
): Promise<ArrayBuffer> {
	const exportSongIndex = resolveSingleAySongIndex(project, songIndex);
	const song = project.songs[exportSongIndex];
	if (!song || (song.chipType || DEFAULT_CHIP_TYPE) !== AY_FORMAT_CHIP_TYPE) {
		throw new Error('Project has no AY songs to export');
	}
	if (song.patterns.length === 0) {
		throw new Error('Song is empty');
	}
	const capture = await captureSongRegisterFrames(project, exportSongIndex, {
		captureDigiSamples: true,
		abortSignal
	});
	const loopFrame = resolveLoopFrame(
		capture.orderIndices,
		project.loopPointId,
		(project.patternOrder || [0]).length,
		capture.songEnded
	);
	const taym = buildTaymFromCapture(capture, { loopFrame: loopFrame ?? undefined });
	const compiled = compileSndhSong(
		taym,
		capture.frames.map((frame) => frame.registers),
		capture.frames.map((frame) => frame.writeEnvelopeShape === true)
	);
	const file = linkSndh(compiled.data, {
		title: project.name,
		author: project.author,
		interruptHz: compiled.interruptHz,
		frameCount: compiled.frameCount,
		usedTimers: compiled.usedTimers
	});
	const copy = new Uint8Array(file.byteLength);
	copy.set(file);
	return copy.buffer;
}

export async function exportToSNDH(
	project: Project,
	songIndex: number = 0,
	onProgress?: (progress: number, message: string) => void,
	abortSignal?: AbortSignal
): Promise<void> {
	try {
		onProgress?.(0, 'Preparing SNDH export...');
		if (abortSignal?.aborted) {
			throw new Error('Export cancelled');
		}
		onProgress?.(20, 'Capturing timer effects...');
		const exportSongIndex = resolveSingleAySongIndex(project, songIndex);
		const song = project.songs[exportSongIndex];
		if (!song || (song.chipType || DEFAULT_CHIP_TYPE) !== AY_FORMAT_CHIP_TYPE) {
			throw new Error('Project has no AY songs to export');
		}
		if (song.patterns.length === 0) {
			throw new Error('Song is empty');
		}
		if (abortSignal?.aborted) {
			throw new Error('Export cancelled');
		}
		const buffer = await generateSndhBuffer(project, songIndex, abortSignal);
		if (abortSignal?.aborted) {
			throw new Error('Export cancelled');
		}
		onProgress?.(90, 'Encoding SNDH file...');
		const blob = new Blob([buffer], { type: 'application/octet-stream' });
		onProgress?.(99, 'Downloading...');
		const filename = project.name || 'export';
		downloadFile(blob, `${sanitizeFilename(filename)}.sndh`);
		onProgress?.(100, 'Complete!');
	} catch (error) {
		if (error instanceof Error && error.message === 'Export cancelled') {
			onProgress?.(0, 'Export cancelled');
			throw error;
		}
		onProgress?.(0, `Error: ${error instanceof Error ? error.message : 'Unknown error'}`);
		throw error;
	}
}
