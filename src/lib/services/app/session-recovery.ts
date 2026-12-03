import type { Project } from '../../models/project';

export interface SessionRecoveryDependencies {
	readBackup(): Promise<Project | null>;
	restoreAudio(project: Project): Promise<void>;
	createProject(): Promise<Project>;
	publish(project: Project, source: 'backup' | 'new'): void;
	rollbackAudio(): void;
}

export type SessionRecoveryResult = { status: 'ready' } | { status: 'failed'; message: string };

export async function openEditingSession(
	dependencies: SessionRecoveryDependencies
): Promise<SessionRecoveryResult> {
	try {
		const backup = await dependencies.readBackup();
		if (backup) {
			await dependencies.restoreAudio(backup);
			dependencies.publish(backup, 'backup');
		} else {
			const project = await dependencies.createProject();
			dependencies.publish(project, 'new');
		}
		return { status: 'ready' };
	} catch (error) {
		console.error('Failed to restore session', error);
		try {
			dependencies.rollbackAudio();
		} catch (rollbackError) {
			console.error('Failed to reset audio after session recovery', rollbackError);
		}
		return {
			status: 'failed',
			message: 'The last session could not be restored. The backup is still saved.'
		};
	}
}
