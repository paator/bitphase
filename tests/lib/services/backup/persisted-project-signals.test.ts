import { describe, expect, it, vi } from 'vitest';
import {
	preserveBackupRecord,
	resolveAutobackupEntry,
	type AutobackupEntry
} from '@/lib/services/backup/autobackup-service';
import { readPersistedProjectSignals } from '@/lib/services/backup/persisted-project-signals';

describe('persisted project signals', () => {
	it('includes the loop marker in the saved project identity', () => {
		const project = {
			songs: [],
			patterns: [],
			patternOrder: [0],
			patternOrderColors: {},
			loopPointId: 3,
			settings: {},
			tables: [],
			instruments: []
		};

		expect(readPersistedProjectSignals(project)).toBe(3);
		expect(readPersistedProjectSignals({ ...project, loopPointId: 0 })).toBe(0);
	});
});

describe('preserved autobackup records', () => {
	it('copies the latest backup without sharing its bytes', async () => {
		const data = new Uint8Array([4, 5, 6]).buffer;
		const records = new Map<string, AutobackupEntry>();

		await expect(
			preserveBackupRecord(
				async (key) => (key === 'latest' ? { timestamp: 9, data } : undefined),
				async (key, entry) => {
					records.set(key, entry);
				}
			)
		).resolves.toBe(true);

		const preserved = records.get('preserved');
		expect(preserved?.timestamp).toBe(9);
		expect(preserved?.data).not.toBe(data);
		expect(new Uint8Array(preserved?.data ?? new ArrayBuffer(0))).toEqual(
			new Uint8Array([4, 5, 6])
		);
	});

	it('does nothing when there is no backup to preserve', async () => {
		const write = vi.fn();
		await expect(preserveBackupRecord(async () => undefined, write)).resolves.toBe(false);
		expect(write).not.toHaveBeenCalled();
	});

	it('restores the preserved backup when latest is missing', () => {
		const latest = { timestamp: 1, data: new Uint8Array([1]).buffer };
		const preserved = { timestamp: 2, data: new Uint8Array([2]).buffer };

		expect(resolveAutobackupEntry(latest, preserved)).toBe(latest);
		expect(resolveAutobackupEntry(undefined, preserved)).toBe(preserved);
		expect(resolveAutobackupEntry({ timestamp: 3, data: new ArrayBuffer(0) }, preserved)).toBe(
			preserved
		);
		expect(resolveAutobackupEntry(undefined, undefined)).toBeNull();
	});
});
