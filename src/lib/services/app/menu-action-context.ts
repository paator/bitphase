import type { Project } from '../../models/project';
import type { Song } from '../../models/song';
import type { AudioService } from '../audio/audio-service';
import type { ProjectService } from '../project/project-service';

export interface MenuModals {
	confirm: unknown;
	message: unknown;
	settings: unknown;
	about: unknown;
	effects: unknown;
	userScripts: unknown;
	transpose: unknown;
	changeInstrument: unknown;
	wavExportSettings: unknown;
	tapExport: unknown;
	progress: unknown;
}

export interface PatternEditorRef {
	runEditorCommand?(action: string): void;
	hasSelection?(): boolean;
	getSelectedChannelIndex?(): number;
	applyScript?(result: unknown): void;
	changeSelectionInstrument?(instrument: number): void;
}

export interface PlaybackCommands {
	togglePlayback(): void;
	playFromCursor(): void;
	playPattern(): void;
	moveToBeginning(): void;
}

export interface MenuActionContext {
	playback: PlaybackCommands;
	getPatternEditor(): PatternEditorRef | null;
	getCurrentProject(): Project;
	applyProject(project: Project): void;
	removeSong(index: number): void;
	addSong(song: Song): void;
	setActiveSongIndex(index: number): void;
	getSongsLength(): number;
	getActiveSongIndex(): number;
	container: { audioService: AudioService };
	projectService: ProjectService;
	playbackStore: { isPlaying: boolean };
	modals: MenuModals;
	open: (component: unknown, props?: Record<string, unknown>) => Promise<unknown>;
	handleFileImport: (action: string, onFilePicked?: () => void) => Promise<Project | null>;
	handleFileExport: (action: string, project: Project) => Promise<boolean>;
	readPreservedBackup: () => Promise<Project | null>;
	clearAutobackup: () => Promise<void>;
	resetPatternEditor: () => void;
	syncChipProcessors: () => void;
	toggleExpandPanel: () => void;
	checkForUpdates: () => Promise<void>;
	openDocumentation: () => Promise<void>;
	runPatternEditCommand: (action: string) => void;
}
