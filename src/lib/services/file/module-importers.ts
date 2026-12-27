import type { Project } from '../../models/project';
import { loadPT3File, loadVT2File } from './modules/vt-converter';
import { isPT3Buffer } from './modules/pt3-to-vt2';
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
		matches: (buffer) => isPT3Buffer(buffer),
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

function describeUnknownContent(buffer: ArrayBuffer): string {
	if (buffer.byteLength === 0) return 'is empty';
	const start = String.fromCharCode(...new Uint8Array(buffer.slice(0, 16)));
	if (start.startsWith('PK')) return 'is a ZIP archive, so unpack it first';
	if (/^\s*<(!doctype|html)/i.test(start)) return 'is a web page, not a module';
	return `has an unknown format and starts with “${start.replace(/[^\x20-\x7e]/g, '.')}”`;
}

export function unknownModuleMessage(fileName: string, buffer: ArrayBuffer): string {
	const labels = MODULE_IMPORTERS.map((importer) => importer.label).join(', ');
	return `“${fileName}” ${describeUnknownContent(buffer)}. Bitphase can open ${labels} modules.`;
}
