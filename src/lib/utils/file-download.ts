import { invoke, isTauri } from '@tauri-apps/api/core';
import { filePickerAccept } from './file-picker-accept';
import { message } from '@tauri-apps/plugin-dialog';

const DOWNLOAD_URL_LIFETIME_MS = 60_000;

async function saveWithNativeDialog(blob: Blob, filename: string): Promise<boolean> {
	try {
		return await invoke<boolean>('save_file', new Uint8Array(await blob.arrayBuffer()), {
			headers: { 'x-file-name': encodeURIComponent(filename) }
		});
	} catch (error) {
		await message(`Could not save ${filename}: ${error}`, { kind: 'error' });
		return false;
	}
}

/** Resolves to false when the desktop save dialog is cancelled or the file cannot be written. */
export async function downloadFile(blob: Blob, filename: string): Promise<boolean> {
	if (isTauri()) return saveWithNativeDialog(blob, filename);
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	document.body.removeChild(link);
	setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_LIFETIME_MS);
	return true;
}

export function downloadJson(filename: string, data: unknown): Promise<boolean> {
	const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
	return downloadFile(blob, filename.endsWith('.json') ? filename : `${filename}.json`);
}

export function pickFileAsText(accept = '.json'): Promise<string> {
	return new Promise((resolve, reject) => {
		const input = document.createElement('input');
		input.type = 'file';
		input.accept = filePickerAccept(accept);
		input.onchange = async (e) => {
			const file = (e.target as HTMLInputElement).files?.[0];
			if (!file) {
				reject(new Error('No file selected'));
				return;
			}
			try {
				resolve(await file.text());
			} catch (err) {
				reject(err);
			}
		};
		input.oncancel = () => reject(new Error('No file selected'));
		input.click();
	});
}

export function sanitizeFilename(name: string): string {
	return name.replace(/[^a-z0-9]/gi, '_').toLowerCase();
}
