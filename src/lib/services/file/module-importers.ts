import type { Project } from '../../models/project';
import { loadPT3File, loadVT2File } from './modules/vt-converter';
import { isTaymBuffer, loadTaymFile } from './taym/taym-import';
import { isPsgBuffer, loadPsgFile } from './ay/psg-import';
import { isFtmBuffer, loadFtmFile } from './nes/ftm-import';
import { isEtrackerBuffer, loadEtrackerFile } from './saa/etracker-import';

export interface ModuleImporter {
	id: string;
	label: string;
	extensions: readonly string[];
	matches(buffer: ArrayBuffer, header: string): boolean;
	load(file: File): Promise<Project>;
}

export const MODULE_IMPORTERS: readonly ModuleImporter[] = [
	{
		id: 'etracker',
		label: 'E-Tracker',
		extensions: ['.cop', '.etc', '.saa', '.sng', '.m'],
		matches: (buffer) => isEtrackerBuffer(buffer),
		load: loadEtrackerFile
	},
	{
		id: 'ftm',
		label: 'FTM',
		extensions: ['.ftm', '.0cc', '.dnm'],
		matches: (buffer) => isFtmBuffer(buffer),
		load: loadFtmFile
	},
	{
		id: 'taym',
		label: 'TAYM',
		extensions: ['.taym'],
		matches: (buffer) => isTaymBuffer(buffer),
		load: loadTaymFile
	},
	{
		id: 'psg',
		label: 'PSG',
		extensions: ['.psg'],
		matches: (buffer) => isPsgBuffer(buffer),
		load: loadPsgFile
	},
	{
		id: 'pt3',
		label: 'PT3',
		extensions: ['.pt3'],
		matches: (_buffer, header) =>
			header.startsWith('ProTracker 3.') || header.startsWith('Vortex Tracker II'),
		load: loadPT3File
	},
	{
		id: 'vt2',
		label: 'VT2',
		extensions: ['.vt2'],
		matches: (_buffer, header) => header.startsWith('[Module]'),
		load: loadVT2File
	}
];

export function moduleImportAccept(): string {
	return MODULE_IMPORTERS.flatMap((importer) => importer.extensions).join(',');
}

export function findModuleImporter(buffer: ArrayBuffer, header: string): ModuleImporter | null {
	return MODULE_IMPORTERS.find((importer) => importer.matches(buffer, header)) ?? null;
}

export function unknownModuleMessage(): string {
	const labels = MODULE_IMPORTERS.map((importer) => importer.label).join(', ');
	return `Unknown format. Expected ${labels} (${moduleImportAccept()}).`;
}
