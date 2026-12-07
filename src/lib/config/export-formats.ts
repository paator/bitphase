import type { MenuItem } from '../components/Menu/types';
import type { Project } from '../models/project';
import type { ChipConfiguration } from '../services/file/chip-configuration';
import { canExportPsg, canExportPsgZip, exportToPSG } from '../services/file/ay/psg-export';
import { canExportSndh, exportToSNDH } from '../services/file/ay/sndh-export';
import { canExportTaym, canExportTaymZip, exportToTaym } from '../services/file/taym/taym-export';
import { canExportVgm } from '../services/file/vgm/vgm-chip-codecs';
import { exportToVGM } from '../services/file/vgm/vgm-export';
import { canExportNsf, exportToNSF } from '../services/file/nes/nsf-export';
import { exportToWAV } from '../services/file/wav/wav-export';
import type { WavExportSettings } from '../services/file/wav/wav-export-settings';
import { canExportTap, exportToTap } from '../services/file/tap/tap-export';
import type { TapExportSettings } from '../services/file/tap/tap-settings';

export interface ExportRequest {
	project: Project;
	onProgress: (progress: number, message: string) => void;
	abortSignal: AbortSignal;
	wavSettings?: WavExportSettings;
	tapSettings?: TapExportSettings;
}

export interface ExportFormat {
	id: string;
	label: string;
	action: string;
	isAvailable: (config: ChipConfiguration) => boolean;
	run: (request: ExportRequest) => Promise<void>;
}

function runPsg(request: ExportRequest): Promise<void> {
	return exportToPSG(request.project, 0, request.onProgress, request.abortSignal);
}

function runTaym(request: ExportRequest): Promise<void> {
	return exportToTaym(request.project, 0, request.onProgress, request.abortSignal);
}

function runSndh(request: ExportRequest): Promise<void> {
	return exportToSNDH(request.project, 0, request.onProgress, request.abortSignal);
}

function runVgm(request: ExportRequest): Promise<void> {
	return exportToVGM(request.project, 0, request.onProgress, request.abortSignal);
}

function runNsf(request: ExportRequest): Promise<void> {
	return exportToNSF(request.project, request.onProgress, request.abortSignal);
}

function runWav(request: ExportRequest): Promise<void> {
	return exportToWAV(request.project, request.wavSettings, request.onProgress, request.abortSignal);
}

function runTap(request: ExportRequest): Promise<void> {
	if (!request.tapSettings) throw new Error('TAP export settings are missing');
	return exportToTap(request.project, request.tapSettings, request.onProgress, request.abortSignal);
}

const EXPORT_FORMATS: readonly ExportFormat[] = [
	{ id: 'wav', label: 'WAV', action: 'export-wav', isAvailable: () => true, run: runWav },
	{ id: 'psg', label: 'PSG', action: 'export-psg', isAvailable: canExportPsg, run: runPsg },
	{ id: 'taym', label: 'TAYM', action: 'export-taym', isAvailable: canExportTaym, run: runTaym },
	{
		id: 'psg-zip',
		label: 'PSG (ZIP)',
		action: 'export-psg-zip',
		isAvailable: canExportPsgZip,
		run: runPsg
	},
	{
		id: 'taym-zip',
		label: 'TAYM (ZIP)',
		action: 'export-taym-zip',
		isAvailable: canExportTaymZip,
		run: runTaym
	},
	{ id: 'sndh', label: 'SNDH', action: 'export-sndh', isAvailable: canExportSndh, run: runSndh },
	{ id: 'vgm', label: 'VGM', action: 'export-vgm', isAvailable: canExportVgm, run: runVgm },
	{ id: 'nsf', label: 'NSF', action: 'export-nsf', isAvailable: canExportNsf, run: runNsf },
	{ id: 'tap', label: 'TAP', action: 'export-tap', isAvailable: canExportTap, run: runTap }
];

export function getAvailableExportFormats(config: ChipConfiguration): ExportFormat[] {
	return EXPORT_FORMATS.filter((format) => format.isAvailable(config));
}

export function getExportFormat(id: string): ExportFormat | null {
	return EXPORT_FORMATS.find((format) => format.id === id) ?? null;
}

export function getExportFormatByAction(action: string): ExportFormat | null {
	return EXPORT_FORMATS.find((format) => format.action === action) ?? null;
}

export function buildExportMenuItems(config: ChipConfiguration): MenuItem[] {
	return getAvailableExportFormats(config).map((format) => ({
		label: format.label,
		type: 'normal' as const,
		action: format.action
	}));
}
