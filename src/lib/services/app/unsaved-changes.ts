import { Project } from '../../models/project';
import { FileExportService } from '../file/project/file-export';

export class UnsavedChanges {
	private readonly blank = this.snapshot(new Project());
	private saved = this.blank;

	snapshot(project: Project): string {
		return FileExportService.serializeProject(project);
	}

	markSaved(snapshot: string): void {
		this.saved = snapshot;
	}

	markUnsaved(): void {
		this.saved = this.blank;
	}

	existIn(project: Project): boolean {
		const current = this.snapshot(project);
		return current !== this.saved && current !== this.blank;
	}
}
