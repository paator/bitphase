import { describe, expect, it, vi } from 'vitest';
import type { Project } from '@/lib/models/project';
import { openEditingSession } from '@/lib/services/app/session-recovery';

const backup = { name: 'backup' } as Project;
const fresh = { name: 'fresh' } as Project;

function dependencies() {
	return {
		readBackup: vi.fn(async () => backup),
		restoreAudio: vi.fn(async () => undefined),
		createProject: vi.fn(async () => fresh),
		publish: vi.fn(),
		rollbackAudio: vi.fn()
	};
}

describe('editing session recovery', () => {
	it('restores a saved session', async () => {
		const deps = dependencies();

		await expect(openEditingSession(deps)).resolves.toEqual({ status: 'ready' });

		expect(deps.restoreAudio).toHaveBeenCalledWith(backup);
		expect(deps.publish).toHaveBeenCalledWith(backup, 'backup');
		expect(deps.createProject).not.toHaveBeenCalled();
		expect(deps.rollbackAudio).not.toHaveBeenCalled();
	});

	it('opens a new project when no backup exists', async () => {
		const deps = dependencies();
		deps.readBackup.mockResolvedValue(null);

		await expect(openEditingSession(deps)).resolves.toEqual({ status: 'ready' });

		expect(deps.createProject).toHaveBeenCalledOnce();
		expect(deps.publish).toHaveBeenCalledWith(fresh, 'new');
		expect(deps.restoreAudio).not.toHaveBeenCalled();
	});

	it('keeps the editor closed when the backup cannot be read', async () => {
		const deps = dependencies();
		deps.readBackup.mockRejectedValue(new Error('corrupt backup'));

		await expect(openEditingSession(deps)).resolves.toMatchObject({ status: 'failed' });

		expect(deps.publish).not.toHaveBeenCalled();
		expect(deps.rollbackAudio).toHaveBeenCalledOnce();
	});

	it('rolls audio back when restoring the backup fails', async () => {
		const deps = dependencies();
		deps.restoreAudio.mockRejectedValue(new Error('missing wasm'));

		await expect(openEditingSession(deps)).resolves.toMatchObject({ status: 'failed' });

		expect(deps.publish).not.toHaveBeenCalled();
		expect(deps.rollbackAudio).toHaveBeenCalledOnce();
	});
});
