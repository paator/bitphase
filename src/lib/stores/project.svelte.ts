import type { Song, Instrument, Pattern } from '../models/song';
import {
	DEFAULT_PATTERN_LENGTH,
	Instrument as InstrumentModel,
	tempoForInterruptFrequency
} from '../models/song';
import { Project, Table, normalizeInitialSpeed, normalizeTempo } from '../models/project';
import {
	filterInstrumentsForActiveChipTypes,
	resolveInstrumentChipType
} from '../services/instrument/instrument-filter';
import { getNextAvailableInstrumentId } from '../utils/instrument-id';
import { channelMuteStore } from './channel-mute.svelte';
import { undoRedoStore } from './undo-redo.svelte';
import type { ProjectDiff, ProjectHistoryEntry, ProjectHistoryMetadata } from '../models/history';
import { HistoryClone } from '../services/history/history-clone';
import { ProjectDiffService } from '../services/history/project-diff-service';
import { ProjectHistoryEntryFactory } from '../services/history/project-history-entry-factory';

class ProjectStore {
	songs = $state<Song[]>([]);
	patterns = $state<Pattern[][]>([]);
	patternOrder = $state<number[]>([]);
	loopPointId = $state(0);
	patternOrderColors = $state<Record<number, string>>({});
	tables = $state<Table[]>([]);
	instruments = $state<Instrument[]>([]);
	settings = $state<Record<string, unknown>>({
		title: '',
		author: '',
		initialSpeed: 3,
		tempo: 0,
		interruptFrequency: 50,
		defaultPatternLength: DEFAULT_PATTERN_LENGTH
	});
	initialized = $state(false);

	recordHistory(metadata: ProjectHistoryMetadata, diffs: ProjectDiff[]): ProjectHistoryEntry | null {
		if (undoRedoStore.isApplying) return null;
		const entry = ProjectHistoryEntryFactory.create(metadata, diffs);
		if (entry) undoRedoStore.pushProjectEntry(entry);
		return entry ?? null;
	}

	recordCoalescedHistory(
		key: string,
		metadata: ProjectHistoryMetadata,
		diffs: ProjectDiff[]
	): void {
		if (undoRedoStore.isApplying) return;
		undoRedoStore.recordCoalescedProjectEntry(key, metadata, diffs);
	}

	applyHistoryEntry(entry: ProjectHistoryEntry, direction: 'undo' | 'redo'): void {
		const diffs = direction === 'undo' ? entry.inverseDiffs : entry.diffs;
		ProjectDiffService.applyAll(this, diffs);
		this.refreshHistoryDomains(entry);
		this.bindPatternsToSongs();
	}

	touchSongs(): void {
		this.songs = [...this.songs];
	}

	createSetDiff(path: (string | number)[], before: unknown, after: unknown): ProjectDiff {
		return {
			kind: 'set',
			path,
			before: HistoryClone.value(before),
			after: HistoryClone.value(after)
		};
	}

	diffPatterns(before: Pattern[][]): ProjectDiff[] {
		const after = this.patterns;
		const songCount = Math.max(before.length, after.length);
		const diffs: ProjectDiff[] = [];
		for (let songIndex = 0; songIndex < songCount; songIndex++) {
			const left = before[songIndex] ?? [];
			const right = after[songIndex] ?? [];
			if (left.length !== right.length) {
				diffs.push(this.createSetDiff(['patterns', songIndex], left, right));
				continue;
			}
			for (let patternIndex = 0; patternIndex < left.length; patternIndex++) {
				const previous = left[patternIndex];
				const next = right[patternIndex];
				if (previous === next) continue;
				const candidate: ProjectDiff = {
					kind: 'set',
					path: ['patterns', songIndex, patternIndex],
					before: previous,
					after: next
				};
				if (ProjectDiffService.isNoOp(candidate)) continue;
				diffs.push(this.createSetDiff(['patterns', songIndex, patternIndex], previous, next));
			}
		}
		return diffs;
	}

	cloneForHistory<T>(value: T): T {
		return HistoryClone.value(value);
	}

	private refreshHistoryDomains(entry: ProjectHistoryEntry): void {
		if (
			entry.affectedDomains.includes('songs') ||
			entry.affectedDomains.includes('chipSettings') ||
			entry.affectedDomains.includes('virtualChannels')
		) {
			this.songs = [...this.songs];
		}
		if (
			entry.affectedDomains.includes('patterns') ||
			entry.affectedDomains.includes('virtualChannels')
		) {
			this.patterns = [...this.patterns];
		}
		if (entry.affectedDomains.includes('patternOrder')) {
			this.patternOrder = [...this.patternOrder];
			this.patternOrderColors = { ...this.patternOrderColors };
		}
		if (entry.affectedDomains.includes('tables')) {
			this.tables = [...this.tables];
		}
		if (entry.affectedDomains.includes('instruments')) {
			this.instruments = [...this.instruments];
		}
		if (entry.affectedDomains.includes('settings')) {
			this.settings = { ...this.settings };
		}
	}

	applyProject(project: Project): void {
		undoRedoStore.clear();
		channelMuteStore.clear();
		const firstSong = project.songs[0];
		this.settings = {
			title: project.name,
			author: project.author,
			initialSpeed: normalizeInitialSpeed(project.initialSpeed),
			tempo: normalizeTempo(project.tempo),
			interruptFrequency:
				firstSong && firstSong.interruptFrequency > 0 ? firstSong.interruptFrequency : 50,
			defaultPatternLength: firstSong?.defaultPatternLength ?? DEFAULT_PATTERN_LENGTH
		};
		this.patterns = project.songs.map((song) => song.patterns);
		this.songs = project.songs;
		this.patternOrder = project.patternOrder;
		const maxLoop = Math.max(0, project.patternOrder.length - 1);
		this.loopPointId = Math.min(Math.max(0, project.loopPointId), maxLoop);
		this.patternOrderColors = project.patternOrderColors ?? {};
		this.tables = project.tables;
		this.instruments = project.instruments;
	}

	getCurrentProject(): Project {
		this.bindPatternsToSongs();
		const songs = this.songs;
		return new Project(
			this.settings.title as string,
			this.settings.author as string,
			songs,
			this.loopPointId,
			this.patternOrder,
			this.tables,
			this.patternOrderColors,
			this.instruments,
			this.getInitialSpeed(),
			this.getTempo()
		);
	}

	removeSong(index: number): void {
		this.songs = this.songs.filter((_, i) => i !== index);
		this.patterns = this.patterns.filter((_, i) => i !== index);
		this.instruments = filterInstrumentsForActiveChipTypes(this.songs, this.instruments);
		channelMuteStore.removeChip(index);
	}

	addSong(song: Song): void {
		if (this.songs.length > 0 && this.songs[0].interruptFrequency > 0) {
			song.interruptFrequency = this.songs[0].interruptFrequency;
		}
		this.settings.interruptFrequency =
			song.interruptFrequency > 0 ? song.interruptFrequency : 50;
		if (this.songs.length === 0 && !(this.getTempo() > 0)) {
			this.settings.tempo = tempoForInterruptFrequency(song.interruptFrequency);
		}
		const projectDefaultPatternLength = this.settings.defaultPatternLength;
		if (
			typeof projectDefaultPatternLength === 'number' &&
			projectDefaultPatternLength >= 1 &&
			projectDefaultPatternLength <= 256
		) {
			song.defaultPatternLength = projectDefaultPatternLength;
		}
		const nextIndex = this.songs.length;
		this.songs = [...this.songs, song];
		this.patterns = [...this.patterns.slice(0, nextIndex), song.patterns];
		this.ensureDefaultInstrumentForChip(song.chipType);
	}

	private ensureDefaultInstrumentForChip(chipType: string | undefined): void {
		if (!chipType) return;
		const hasInstrumentForChip = this.instruments.some(
			(instrument) => resolveInstrumentChipType(instrument) === chipType
		);
		if (hasInstrumentForChip) return;
		const newId = getNextAvailableInstrumentId(
			this.instruments.map((instrument) => instrument.id)
		);
		if (!newId) return;
		this.instruments = [
			...this.instruments,
			new InstrumentModel(newId, `Instrument ${newId}`, chipType)
		];
	}

	getInitialSpeed(): number {
		return normalizeInitialSpeed(this.settings.initialSpeed);
	}

	getTempo(): number {
		return normalizeTempo(this.settings.tempo);
	}

	getInterruptFrequency(): number {
		const value = Number(this.settings.interruptFrequency);
		if (Number.isFinite(value) && value > 0) return value;
		const songFrequency = this.songs[0]?.interruptFrequency;
		if (typeof songFrequency === 'number' && songFrequency > 0) return songFrequency;
		return 50;
	}

	getDefaultPatternLength(): number {
		const value = this.settings.defaultPatternLength;
		if (typeof value === 'number' && value >= 1 && value <= 256) {
			return Math.floor(value);
		}
		return DEFAULT_PATTERN_LENGTH;
	}

	updatePatterns(songIndex: number, newPatterns: Pattern[]): void {
		if (songIndex < 0 || songIndex >= this.songs.length) return;
		this.patterns[songIndex] = newPatterns;
		this.patterns = [...this.patterns];
		this.bindPatternsToSongs();
	}

	addPatternToAllSongs(pattern: Pattern): void {
		this.patterns = this.patterns.map((songPatterns) => {
			const existing = songPatterns.find((p) => p.id === pattern.id);
			if (existing) {
				return songPatterns.map((p) => (p.id === pattern.id ? pattern : p));
			}
			return [...songPatterns, pattern];
		});
		this.bindPatternsToSongs();
	}

	private bindPatternsToSongs(): void {
		const count = Math.min(this.songs.length, this.patterns.length);
		for (let index = 0; index < count; index++) {
			const song = this.songs[index];
			const next = this.patterns[index] ?? [];
			if (song && song.patterns !== next) {
				song.patterns = next;
			}
		}
	}
}

export const projectStore = new ProjectStore();
undoRedoStore.setProjectEntryApplier((entry, direction) =>
	projectStore.applyHistoryEntry(entry, direction)
);
