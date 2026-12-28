import { DEFAULT_AYM_FREQUENCY } from '../../../chips/ay/ayumi-constants';
import { DEFAULT_AY_REGISTERS, scaleAyRegistersForClock } from '../../../chips/ay/registers';
import { NES_NTSC_CPU_FREQUENCY, NES_PAL_CPU_FREQUENCY } from '../../../chips/nes/schema';
import type { Project } from '../../../models/project';
import { downloadFile, sanitizeFilename } from '../../../utils/file-download';
import { captureVgmProject, capturesFor } from '../vgm/vgm-shared-capture';
import { AY_VGM_CODEC } from '../vgm/chips/ay-vgm-codec';
import { NES_VGM_CODEC } from '../vgm/chips/nes-vgm-codec';
import { captureNesRegisterFrames } from './nes-register-export';
import { encodeNsf, type NsfFrame } from './nsf-encoder';
import { resolveLoopFrame } from '../loop-frame';
import type { ChipConfiguration } from '../chip-configuration';
import {
	matchesNsfChipPolicy,
	NSF_CHIP_POLICY_ERROR,
	resolveNsfSongIndices
} from './nsf-chip-policy';

export function canExportNsf(config: ChipConfiguration): boolean {
	return matchesNsfChipPolicy(config);
}

export function resolveNsfSongs(project: Project): {
	nesIndex: number | null;
	ayIndex: number | null;
} {
	return resolveNsfSongIndices(project.songs);
}

export function sunsoft5bClock(pal: boolean): number {
	const cpu = pal ? NES_PAL_CPU_FREQUENCY : NES_NTSC_CPU_FREQUENCY;
	return Math.floor(cpu / 2);
}

function palFromRate(interruptFrequency: number): boolean {
	return interruptFrequency > 0 && interruptFrequency < 55;
}

export async function exportToNSF(
	project: Project,
	onProgress?: (progress: number, message: string) => void,
	abortSignal?: AbortSignal
): Promise<void> {
	try {
		if (abortSignal?.aborted) {
			throw new Error('Export cancelled');
		}

		const { nesIndex, ayIndex } = resolveNsfSongs(project);
		const patternOrder = project.patternOrder || [0];
		onProgress?.(0, 'Preparing NSF export...');

		let frames: NsfFrame[];
		let interruptFrequency: number;
		let pal: boolean;
		let orderIndices: number[];
		let songEnded: boolean;
		let loopFrame: number | undefined;

		if (ayIndex == null && nesIndex != null) {
			const song = project.songs[nesIndex];
			if (!song) throw new Error(NSF_CHIP_POLICY_ERROR);
			const captured = await captureNesRegisterFrames(project, nesIndex, {
				onProgress,
				abortSignal
			});
			frames = captured.frames.map((regs, index) => ({
				regs,
				dpcm: captured.dpcmFrames[index] ?? null,
				lengthReloads: captured.lengthReloads[index] ?? []
			}));
			interruptFrequency = captured.interruptFrequency;
			pal = song.chipVariant === 'PAL';
			orderIndices = captured.orderIndices;
			songEnded = captured.songEnded;
			loopFrame = captured.loopFrame;
		} else {
			const captured = await captureVgmProject(
				project,
				[
					{ codec: AY_VGM_CODEC, songIndices: ayIndex != null ? [ayIndex] : [] },
					{ codec: NES_VGM_CODEC, songIndices: nesIndex != null ? [nesIndex] : [] }
				],
				{ onProgress, abortSignal }
			);
			const ay = capturesFor(captured, AY_VGM_CODEC)[0];
			const nes = capturesFor(captured, NES_VGM_CODEC)[0];
			const aySong = ayIndex != null ? project.songs[ayIndex] : undefined;
			const nesSong = nesIndex != null ? project.songs[nesIndex] : undefined;
			pal = nesSong
				? nesSong.chipVariant === 'PAL'
				: palFromRate(captured.interruptFrequency);
			const sourceHz = aySong?.chipFrequency || DEFAULT_AYM_FREQUENCY;
			const targetHz = sunsoft5bClock(pal);
			const scaled = (ay?.frames ?? []).map((frame) =>
				scaleAyRegistersForClock(frame.registers, sourceHz, targetHz)
			);
			const hold = scaled[scaled.length - 1] ?? [...DEFAULT_AY_REGISTERS];
			const count = Math.max(scaled.length, nes?.frames.length ?? 0);
			frames = [];
			for (let index = 0; index < count; index++) {
				frames.push({
					regs: nes?.frames[index] ?? [],
					dpcm: nes?.dpcmFrames[index] ?? null,
					lengthReloads: nes?.lengthReloads[index] ?? [],
					ay: scaled[index] ?? hold,
					ayEnvelope: Boolean(ay?.frames[index]?.writeEnvelopeShape)
				});
			}
			interruptFrequency = captured.interruptFrequency;
			orderIndices = captured.orderIndices;
			songEnded = captured.songEnded;
			loopFrame = captured.loopFrame;
		}

		if (abortSignal?.aborted) {
			throw new Error('Export cancelled');
		}

		const bytes = encodeNsf({
			title: project.name || 'Untitled',
			artist: project.author || '',
			interruptFrequency: interruptFrequency > 0 ? interruptFrequency : 50,
			pal,
			frames,
			loopFrame:
				loopFrame ??
				resolveLoopFrame(orderIndices, project.loopPointId, patternOrder.length, songEnded)
		});

		if (abortSignal?.aborted) {
			throw new Error('Export cancelled');
		}

		onProgress?.(99, 'Downloading...');
		const filename = `${sanitizeFilename(project.name || 'export')}.nsf`;
		await downloadFile(new Blob([bytes], { type: 'application/octet-stream' }), filename);
		onProgress?.(100, 'Complete!');
	} catch (error) {
		if (error instanceof Error && error.message === 'Export cancelled') {
			onProgress?.(0, 'Export cancelled');
			throw error;
		}
		console.error('Failed to export NSF:', error);
		onProgress?.(0, `Error: ${error instanceof Error ? error.message : 'Unknown error'}`);
		throw error;
	}
}
