import type { Project } from '../../models/project';
import { FileExportService } from '../file/project/file-export';
import { FileImportService } from '../file/project/file-import';

const DB_NAME = 'bitphase';
const DB_VERSION = 1;
const STORE_NAME = 'autobackup';
const KEY_LATEST = 'latest';
const KEY_PRESERVED = 'preserved';

export interface AutobackupEntry {
	timestamp: number;
	data: ArrayBuffer;
}

function openDb(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(DB_NAME, DB_VERSION);
		request.onerror = () => reject(request.error);
		request.onsuccess = () => resolve(request.result);
		request.onupgradeneeded = (event) => {
			const db = (event.target as IDBOpenDBRequest).result;
			if (!db.objectStoreNames.contains(STORE_NAME)) {
				db.createObjectStore(STORE_NAME);
			}
		};
	});
}

export async function preserveBackupRecord(
	read: (key: string) => Promise<AutobackupEntry | undefined>,
	write: (key: string, entry: AutobackupEntry) => Promise<void>
): Promise<boolean> {
	const latest = await read(KEY_LATEST);
	if (!hasBackupData(latest)) return false;
	await write(KEY_PRESERVED, {
		timestamp: latest.timestamp,
		data: latest.data.slice(0)
	});
	return true;
}

function hasBackupData(entry: AutobackupEntry | undefined): entry is AutobackupEntry {
	return !!entry?.data && entry.data.byteLength > 0;
}

export function resolveAutobackupEntry(
	latest: AutobackupEntry | undefined,
	preserved: AutobackupEntry | undefined
): AutobackupEntry | null {
	if (hasBackupData(latest)) return latest;
	if (hasBackupData(preserved)) return preserved;
	return null;
}

function readStore(db: IDBDatabase, key: string): Promise<AutobackupEntry | undefined> {
	return new Promise((resolve, reject) => {
		const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(key);
		request.onerror = () => reject(request.error);
		request.onsuccess = () => resolve(request.result as AutobackupEntry | undefined);
	});
}

function writeStore(db: IDBDatabase, key: string, entry: AutobackupEntry): Promise<void> {
	return new Promise((resolve, reject) => {
		const request = db
			.transaction(STORE_NAME, 'readwrite')
			.objectStore(STORE_NAME)
			.put(entry, key);
		request.onerror = () => reject(request.error);
		request.onsuccess = () => resolve();
	});
}

let activeSave: Promise<void> | null = null;
let pendingProject: Project | null = null;

async function readProject(entry: AutobackupEntry): Promise<Project> {
	const blob = new Blob([entry.data], { type: 'application/gzip' });
	const text = await FileImportService.decompressData(blob);
	return FileImportService.reconstructFromJsonAsync(text);
}

async function readPreservedEntry(): Promise<AutobackupEntry | null> {
	const db = await openDb();
	try {
		const entry = await readStore(db, KEY_PRESERVED);
		return hasBackupData(entry) ? entry : null;
	} finally {
		db.close();
	}
}

async function writeToDb(project: Project): Promise<void> {
	const serialized = FileExportService.serializeProject(project);
	const blob = await FileExportService.compressData(serialized);
	const data = await blob.arrayBuffer();
	const entry: AutobackupEntry = { timestamp: Date.now(), data };

	const db = await openDb();
	return new Promise((resolve, reject) => {
		const tx = db.transaction(STORE_NAME, 'readwrite');
		tx.objectStore(STORE_NAME).put(entry, KEY_LATEST);
		tx.onabort = () => {
			db.close();
			reject(tx.error);
		};
		tx.oncomplete = () => {
			db.close();
			resolve();
		};
	});
}

function runSaveQueue(project: Project): Promise<void> {
	if (activeSave) {
		pendingProject = project;
		return activeSave;
	}
	activeSave = writeToDb(project).finally(() => {
		activeSave = null;
		const next = pendingProject;
		pendingProject = null;
		if (next) {
			void runSaveQueue(next).catch(reportSaveError);
		}
	});
	return activeSave;
}

function reportSaveError(error: unknown): void {
	console.error('Failed to back up the project', error);
}

const AUTOBACKUP_DELAY_MS = 1000;
let scheduledSave: ReturnType<typeof setTimeout> | null = null;

function cancelScheduledSave(): void {
	if (scheduledSave === null) return;
	clearTimeout(scheduledSave);
	scheduledSave = null;
}

export const autobackupService = {
	saveAutobackup(project: Project): void {
		cancelScheduledSave();
		void runSaveQueue(project).catch(reportSaveError);
	},

	async flushAutobackup(readProject: () => Project): Promise<void> {
		while (activeSave) await activeSave.catch(() => {});
		cancelScheduledSave();
		await runSaveQueue(readProject());
	},

	async preserveLatestAutobackup(): Promise<void> {
		const db = await openDb();
		try {
			await preserveBackupRecord(
				(key) => readStore(db, key),
				(key, entry) => writeStore(db, key, entry)
			);
		} finally {
			db.close();
		}
	},

	scheduleAutobackup(readProject: () => Project): void {
		cancelScheduledSave();
		scheduledSave = setTimeout(() => {
			scheduledSave = null;
			void runSaveQueue(readProject()).catch(reportSaveError);
		}, AUTOBACKUP_DELAY_MS);
	},

	async getAutobackup(): Promise<Project | null> {
		const db = await openDb();
		try {
			const latest = await readStore(db, KEY_LATEST);
			const preserved = hasBackupData(latest)
				? undefined
				: await readStore(db, KEY_PRESERVED);
			const entry = resolveAutobackupEntry(latest, preserved);
			return entry ? await readProject(entry) : null;
		} finally {
			db.close();
		}
	},

	async hasPreservedAutobackup(): Promise<boolean> {
		return (await readPreservedEntry()) !== null;
	},

	async getPreservedAutobackup(): Promise<Project | null> {
		const entry = await readPreservedEntry();
		return entry ? readProject(entry) : null;
	},

	async clearAutobackup(): Promise<void> {
		const db = await openDb();
		return new Promise((resolve, reject) => {
			const tx = db.transaction(STORE_NAME, 'readwrite');
			const store = tx.objectStore(STORE_NAME);
			const request = store.delete(KEY_LATEST);
			request.onerror = () => {
				db.close();
				reject(request.error);
			};
			request.onsuccess = () => {
				db.close();
				resolve();
			};
		});
	}
};
