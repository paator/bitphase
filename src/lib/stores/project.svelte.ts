import type { Song, Instrument, Pattern, SongSequence } from '../models/song';
import {
	DEFAULT_PATTERN_LENGTH,
	Instrument as InstrumentModel,
	tempoForInterruptFrequency
} from '../models/song';
import type { ChipSetup } from '../models/chip-setup';
import { COMMAND_DELAY_STYLE_SETTING, CommandDelayStyle } from '../models/command-delay-style';
import {
	Project,
	Table,
	normalizeInitialSpeed,
	normalizeNotes,
	normalizeTempo
} from '../models/project';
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
import {
	canJoinPt3Banks,
	canSplitPt3Banks,
	fillEmptyPt3Banks,
	hasPt3Banks,
	joinPt3Banks,
	splitPt3Banks
} from '../chips/ay/pt3-banks';
import {
	clearInstrumentsWithoutNotes,
	writeNotesForPt3Instruments
} from '../chips/ay/pt3-instruments';
import { schemaForChip } from '../chips/chip-schemas';
import { writeExplicitSlideDelays } from '../services/pattern/zero-delay-slides';
import { planChannelLayoutChange } from '../services/project/channel-layout';
import { renameDefaultItems } from '../chips/ay/pt3-names';
import {
	hasSongBanks,
	itemsForSong,
	removeSongBank,
	replaceSongBank,
	shareSongBank
} from '../utils/song-bank';
import {
	MAX_PT3_SONGS,
	PT3_BANK_ISSUE,
	getPt3CompatibilityIssues,
	isPt3Song
} from '../chips/ay/pt3-compatibility';
import {
	normalizePt3PatternCommandNumbers,
	restoreAyEnvelopeSlides
} from '../chips/ay/pt3-effect-commands';
import { writeExplicitZeroNoise, writeHeldNoiseForPt3 } from '../chips/ay/pt3-noise';
import { writeExplicitTableOff, writeHeldTablesForPt3 } from '../chips/ay/pt3-tables';
import { fitSingleEffectColumn, movePt3EnvelopeSlides } from '../chips/ay/pt3-pattern-editing';
import {
	copySharedSpeedCommands,
	joinTurboSoundOrders,
	type JoinedTurboSoundOrder
} from '../chips/ay/pt3-turbosound-orders';
import { PT3_MODE_SETTING } from '../chips/ay/song-settings';
import { historyFeedbackStore } from './history-feedback.svelte';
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
		notes: '',
		initialSpeed: 3,
		tempo: 0,
		interruptFrequency: 50,
		defaultPatternLength: DEFAULT_PATTERN_LENGTH
	});
	initialized = $state(false);

	activeSongIndex = $state(0);

	get hasSongBanks(): boolean {
		return hasSongBanks(this.instruments) || hasSongBanks(this.tables);
	}

	private get activeBank(): number {
		return this.activeSongIndex < this.songs.length ? this.activeSongIndex : 0;
	}

	get bankSongs(): Song[] {
		return this.hasSongBanks
			? this.songs.slice(this.activeBank, this.activeBank + 1)
			: this.songs;
	}

	get bankInstruments(): Instrument[] {
		return this.hasSongBanks
			? itemsForSong(this.instruments, this.activeBank)
			: this.instruments;
	}

	set bankInstruments(instruments: Instrument[]) {
		this.instruments = this.hasSongBanks
			? replaceSongBank(this.instruments, this.activeBank, instruments)
			: instruments;
	}

	get bankTables(): Table[] {
		return this.hasSongBanks ? itemsForSong(this.tables, this.activeBank) : this.tables;
	}

	set bankTables(tables: Table[]) {
		this.tables = this.hasSongBanks
			? replaceSongBank(this.tables, this.activeBank, tables)
			: tables;
	}

	private splitBanks(): void {
		if (!this.pt3Mode || this.songs.length < 2) return;
		const banks = hasPt3Banks(this) ? this : splitPt3Banks(this, this.patterns);
		if (banks) Object.assign(this, fillEmptyPt3Banks(banks, this.songs.length));
	}

	private joinBanks(): void {
		if (!this.hasSongBanks) return;
		const shared = joinPt3Banks(this, this.patterns);
		if (shared) Object.assign(this, shared);
	}

	get pt3Mode(): boolean {
		return this.songs.some(isPt3Song);
	}

	get commandDelayStyle(): CommandDelayStyle {
		return this.songs[0]?.commandDelayStyle ?? CommandDelayStyle.Bitphase;
	}

	setCommandDelayStyle(style: CommandDelayStyle): void {
		if (this.pt3Mode || this.commandDelayStyle === style) return;
		const diffs = this.songs.map((song, index) =>
			this.createSetDiff(
				['songs', index, COMMAND_DELAY_STYLE_SETTING],
				song.commandDelayStyle,
				style
			)
		);
		for (const song of this.songs) song.commandDelayStyle = style;
		this.touchSongs();
		this.recordHistory(
			{
				type: 'settings.update',
				label: 'Update Commands delay style',
				affectedDomains: ['songs']
			},
			diffs
		);
	}

	get notes(): string {
		return normalizeNotes(this.settings.notes);
	}

	setNotes(value: string): void {
		const before = this.notes;
		const after = normalizeNotes(value);
		if (before === after) return;
		this.settings.notes = after;
		this.recordHistory(
			{
				type: 'settings.update',
				label: 'Update notes',
				affectedDomains: ['settings']
			},
			[this.createSetDiff(['settings', 'notes'], before, after)]
		);
	}

	get independentOrders(): boolean {
		return this.songs.some((song) => song.sequence !== undefined);
	}

	orderForSong(index: number): SongSequence {
		return (
			this.songs[index]?.sequence ?? {
				patternOrder: this.patternOrder,
				loopPointId: this.loopPointId,
				patternOrderColors: this.patternOrderColors,
				initialSpeed: this.getInitialSpeed()
			}
		);
	}

	setSongOrderField<K extends keyof SongSequence>(
		index: number,
		key: K,
		value: SongSequence[K]
	): void {
		const song = this.songs[index];
		if (!song?.sequence) {
			Object.assign(key === 'initialSpeed' ? this.settings : this, { [key]: value });
			return;
		}
		song.sequence = { ...song.sequence, [key]: value };
		this.touchSongs();
	}

	songInfo(index: number): { title: string; author: string } {
		const song = index > 0 ? this.songs[index] : undefined;
		return {
			title: song?.title ?? String(this.settings.title ?? ''),
			author: song?.author ?? String(this.settings.author ?? '')
		};
	}

	setSongInfo(index: number, key: 'title' | 'author', value: string): void {
		const song = index > 0 ? this.songs[index] : undefined;
		const before = song ? song[key] : this.settings[key];
		if (before === value) return;
		if (song) {
			song[key] = value;
			this.touchSongs();
		} else {
			this.settings[key] = value;
		}
		this.recordCoalescedHistory(
			`songInfo:${index}:${key}`,
			{
				type: 'settings.update',
				label: song ? `Update AY ${index + 1} ${key}` : `Update ${key}`,
				affectedDomains: [song ? 'songs' : 'settings']
			},
			[this.createSetDiff(song ? ['songs', index, key] : ['settings', key], before, value)]
		);
	}

	private enableIndependentOrders(): void {
		if (this.songs.length < 2) return;
		if (!this.independentOrders) {
			copySharedSpeedCommands(this.patterns, this.orderForSong(0));
		}
		const { patternOrder, loopPointId, patternOrderColors, initialSpeed } =
			this.orderForSong(0);
		for (const song of this.songs) {
			song.sequence ??= {
				patternOrder: [...patternOrder],
				loopPointId,
				patternOrderColors: { ...patternOrderColors },
				initialSpeed
			};
		}
	}

	private joinIndependentOrders(): JoinedTurboSoundOrder | null {
		return joinTurboSoundOrders(
			this.songs.map((_, index) => ({
				patterns: this.patterns[index] ?? [],
				sequence: this.orderForSong(index)
			}))
		);
	}

	private applySharedOrder({ sequence, patterns }: JoinedTurboSoundOrder): void {
		for (const song of this.songs) song.sequence = undefined;
		this.patternOrder = [...sequence.patternOrder];
		this.loopPointId = sequence.loopPointId;
		this.patternOrderColors = { ...sequence.patternOrderColors };
		this.settings = { ...this.settings, initialSpeed: sequence.initialSpeed };
		this.patterns = patterns;
		this.bindPatternsToSongs();
	}

	pt3ActivationIssues(): string[] {
		const issues = getPt3CompatibilityIssues({
			...this.pt3State(),
			settings: this.pt3ActivationSettings()
		});
		if (issues.length > 0) return issues;
		if (this.songs.length > 1 && !canSplitPt3Banks(this, this.patterns)) {
			return [PT3_BANK_ISSUE];
		}
		return this.effectColumnIssues();
	}

	private effectColumnIssues(): string[] {
		const drafts = this.cloneForHistory(this.patterns);
		for (const patterns of drafts) {
			patterns.forEach(normalizePt3PatternCommandNumbers);
			movePt3EnvelopeSlides(patterns);
		}
		if (drafts.length > 1 && !this.independentOrders) {
			copySharedSpeedCommands(drafts, this.orderForSong(0));
		}
		return drafts.flatMap((patterns, index) => {
			const blocked = fitSingleEffectColumn(patterns);
			return blocked
				? `AY ${index + 1}, pattern ${String(blocked.id).padStart(2, '0')}: use one effect per channel on each row, and leave a free cell for speed changes and envelope slides.`
				: [];
		});
	}

	private fitPt3EffectColumns(): void {
		for (const [index, song] of this.songs.entries()) {
			if (isPt3Song(song)) fitSingleEffectColumn(this.patterns[index] ?? []);
		}
	}

	private addsEffectColumn(diffs: ProjectDiff[]): boolean {
		const columns = (value: unknown) =>
			Math.max(
				1,
				...([value].flat() as (Pattern | undefined)[]).flatMap(
					(pattern) =>
						pattern?.channels.map((channel) => channel.effectColumnCount ?? 1) ?? []
				)
			);
		return diffs.some(
			(diff) =>
				diff.kind === 'set' &&
				diff.path[0] === 'patterns' &&
				diff.path.length > 1 &&
				diff.path.length <= 3 &&
				columns(diff.after) > columns(diff.before)
		);
	}

	private useVortexTrackerDelays(): void {
		if (this.commandDelayStyle === CommandDelayStyle.Bitphase) {
			this.patterns.forEach(writeExplicitSlideDelays);
		}
		for (const song of this.songs) song.commandDelayStyle = CommandDelayStyle.VortexTracker;
	}

	setPt3Mode(enabled: boolean): boolean {
		const song = this.songs.find((item) => item.chipType === 'ay');
		if (!song || this.pt3Mode === enabled) return false;
		if (enabled && this.pt3ActivationIssues().length > 0) return false;
		const joinsOrders = !enabled && this.independentOrders;
		if (joinsOrders && !this.joinIndependentOrders()) {
			historyFeedbackStore.show(
				'These AY orders do not fit in one shared order. Simplify them before turning off PT3 mode.',
				'blocked'
			);
			return false;
		}
		if (!enabled && this.hasSongBanks && !canJoinPt3Banks(this, this.patterns)) {
			historyFeedbackStore.show(
				'These AYs use more than 35 different ornaments. Remove some before turning off PT3 mode.',
				'blocked'
			);
			return false;
		}
		const beforeInstruments = this.cloneForHistory(this.instruments);
		const beforeTables = this.cloneForHistory(this.tables);
		const before = this.cloneForHistory(this.songs);
		const beforeSettings = this.settings;
		const beforePatterns = this.cloneForHistory(this.patterns);
		const { patternOrder, loopPointId, patternOrderColors } = this;
		if (enabled) {
			this.settings = this.pt3ActivationSettings();
			this.useVortexTrackerDelays();
		}
		const convertNoise = enabled ? writeHeldNoiseForPt3 : writeExplicitZeroNoise;
		const convertInstruments = enabled
			? writeNotesForPt3Instruments
			: clearInstrumentsWithoutNotes;
		const convertTables = enabled ? writeHeldTablesForPt3 : writeExplicitTableOff;
		for (const [index, aySong] of this.songs.entries()) {
			if (aySong.chipType !== 'ay') continue;
			convertNoise(this.patterns[index] ?? [], this.orderForSong(index));
			convertTables(this.patterns[index] ?? [], this.orderForSong(index));
			convertInstruments(this.patterns[index] ?? []);
		}
		if (!enabled) this.joinBanks();
		this.instruments = this.cloneForHistory(this.instruments);
		this.tables = this.cloneForHistory(this.tables);
		renameDefaultItems(this, enabled);
		const joined = joinsOrders ? this.joinIndependentOrders() : null;
		if (joined) this.applySharedOrder(joined);
		for (const [index, aySong] of this.songs.entries()) {
			if (aySong.chipType !== 'ay') continue;
			const patterns = this.patterns[index] ?? [];
			for (const pattern of patterns) {
				normalizePt3PatternCommandNumbers(pattern);
				if (!enabled) restoreAyEnvelopeSlides(pattern);
			}
			if (enabled) {
				this.disableEnvelopePitchDithering(aySong, patterns);
				movePt3EnvelopeSlides(patterns);
			}
			aySong.setSetting(PT3_MODE_SETTING, enabled);
		}
		if (enabled) {
			this.splitBanks();
			this.enableIndependentOrders();
			this.fitPt3EffectColumns();
		}
		this.patterns = [...this.patterns];
		this.touchSongs();
		const entry = this.recordHistory(
			{
				type: 'chipSettings.update',
				label: enabled
					? 'Turn on PT3 compatibility mode'
					: 'Turn off PT3 compatibility mode',
				affectedDomains: [
					'chipSettings',
					'songs',
					'settings',
					'patterns',
					'patternOrder',
					'instruments',
					'tables'
				]
			},
			[
				this.createSetDiff(['songs'], before, this.songs),
				this.createSetDiff(['settings'], beforeSettings, this.settings),
				this.createSetDiff(['instruments'], beforeInstruments, this.instruments),
				this.createSetDiff(['tables'], beforeTables, this.tables),
				this.createSetDiff(['patternOrder'], patternOrder, this.patternOrder),
				this.createSetDiff(['loopPointId'], loopPointId, this.loopPointId),
				this.createSetDiff(
					['patternOrderColors'],
					patternOrderColors,
					this.patternOrderColors
				),
				...this.diffPatterns(beforePatterns)
			]
		);
		return entry !== null;
	}

	private disableEnvelopePitchDithering(setup: ChipSetup, patterns: Pattern[]): void {
		setup.setSetting('envelopePitchDithering', false);
		for (const pattern of patterns) {
			for (const row of pattern.patternRows) {
				const value = row.envelopeValue;
				// Zero keeps the previous period instead of setting a new one.
				if (typeof value === 'number' && value > 0 && !Number.isInteger(value)) {
					row.envelopeValue = Math.max(1, Math.round(value));
				}
			}
		}
	}

	setEnvelopePitchDithering(settingsScope: string, enabled: boolean): void {
		if (enabled && this.pt3Mode) return;
		const beforeSongs = this.cloneForHistory(this.songs);
		const beforePatterns = enabled ? this.patterns : this.cloneForHistory(this.patterns);
		for (const [index, song] of this.songs.entries()) {
			const setup = song.setups.find((item) => item.settingsScope === settingsScope);
			if (!setup) continue;
			if (enabled) setup.setSetting('envelopePitchDithering', true);
			else this.disableEnvelopePitchDithering(setup, this.patterns[index] ?? []);
		}
		this.patterns = [...this.patterns];
		this.bindPatternsToSongs();
		this.touchSongs();
		this.recordHistory(
			{
				type: 'chipSettings.update',
				label: enabled ? 'Enable envelope pitch dithering' : 'Disable envelope pitch dithering',
				affectedDomains: ['chipSettings', 'songs', 'patterns']
			},
			[
				this.createSetDiff(['songs'], beforeSongs, this.songs),
				...this.diffPatterns(beforePatterns)
			]
		);
	}

	changeChannelLayout(
		settingsScope: string,
		key: string,
		value: unknown,
		label: string
	): void {
		const beforeSongs = this.cloneForHistory(this.songs);
		const beforePatterns = this.cloneForHistory(this.patterns);
		const patterns = [...this.patterns];
		for (const [index, song] of this.songs.entries()) {
			if (song.settingsScope !== settingsScope) continue;
			const change = planChannelLayoutChange(
				song,
				patterns[index] ?? [],
				schemaForChip(song.chipType),
				key,
				value
			);
			song.setSetting(key, value);
			song.virtualChannelMap = change.virtualChannelMap;
			song.virtualChannelRoles = change.virtualChannelRoles;
			patterns[index] = change.patterns;
		}
		this.patterns = patterns;
		this.bindPatternsToSongs();
		this.touchSongs();
		this.recordHistory(
			{
				type: 'chipSettings.update',
				label: `Update ${label}`,
				affectedDomains: ['chipSettings', 'songs', 'patterns', 'virtualChannels']
			},
			[
				this.createSetDiff(['songs'], beforeSongs, this.songs),
				...this.diffPatterns(beforePatterns)
			]
		);
	}

	private pt3ActivationSettings(): Record<string, unknown> {
		const isOneTickPerInterrupt = this.getTempo() * 24 === this.getInterruptFrequency() * 60;
		return isOneTickPerInterrupt ? { ...this.settings, tempo: 0 } : this.settings;
	}

	private pt3State() {
		return {
			songs: this.songs,
			patterns: this.patterns,
			patternOrder: this.patternOrder,
			tables: this.tables,
			instruments: this.instruments,
			settings: this.settings
		};
	}

	private pt3StateWith(diffs: ProjectDiff[]) {
		const draft = this.pt3State();
		draft.patterns = this.patterns.map((patterns) => [...patterns]);
		draft.settings = { ...this.settings };
		if (diffs.some((diff) => diff.path[0] === 'songs')) {
			draft.songs = this.cloneForHistory(this.songs);
		}
		ProjectDiffService.applyAll(draft, diffs);
		return draft;
	}

	private newPt3Issue(diffs: ProjectDiff[], state: 'applied' | 'pending'): string | undefined {
		const isPending = state === 'pending';
		const after = getPt3CompatibilityIssues(
			isPending ? this.pt3StateWith(diffs) : this.pt3State()
		);
		if (after.length === 0) return undefined;
		const before = new Set(
			getPt3CompatibilityIssues(
				isPending ? this.pt3State() : this.pt3StateWith(ProjectDiffService.invertAll(diffs))
			)
		);
		return after.find((issue) => !before.has(issue));
	}

	private acceptsPt3Edit(diffs: ProjectDiff[], state: 'applied' | 'pending'): boolean {
		if (!this.pt3Mode) return true;
		const issue = this.addsEffectColumn(diffs)
			? 'Use one effect per channel in PT3 mode.'
			: this.newPt3Issue(diffs, state);
		if (!issue) return true;
		if (state === 'applied') {
			ProjectDiffService.applyAll(this, ProjectDiffService.invertAll(diffs));
			this.bindPatternsToSongs();
			this.touchSongs();
		}
		historyFeedbackStore.show(issue, 'blocked');
		return false;
	}

	recordHistory(
		metadata: ProjectHistoryMetadata,
		diffs: ProjectDiff[],
		state: 'applied' | 'pending' = 'applied'
	): ProjectHistoryEntry | null {
		if (undoRedoStore.isApplying || !this.acceptsPt3Edit(diffs, state)) return null;
		const entry = ProjectHistoryEntryFactory.create(metadata, diffs);
		if (entry) undoRedoStore.pushProjectEntry(entry);
		return entry ?? null;
	}

	recordCoalescedHistory(
		key: string,
		metadata: ProjectHistoryMetadata,
		diffs: ProjectDiff[],
		state: 'applied' | 'pending' = 'applied'
	): boolean {
		if (undoRedoStore.isApplying || !this.acceptsPt3Edit(diffs, state)) return false;
		undoRedoStore.recordCoalescedProjectEntry(key, metadata, diffs);
		return true;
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
				diffs.push(
					this.createSetDiff(['patterns', songIndex, patternIndex], previous, next)
				);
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
			notes: project.notes,
			initialSpeed: normalizeInitialSpeed(project.initialSpeed),
			tempo: normalizeTempo(project.tempo),
			interruptFrequency:
				firstSong && firstSong.interruptFrequency > 0 ? firstSong.interruptFrequency : 50,
			defaultPatternLength: firstSong?.defaultPatternLength ?? DEFAULT_PATTERN_LENGTH
		};
		this.patterns = project.songs.map((song) => {
			if (isPt3Song(song)) {
				this.disableEnvelopePitchDithering(song, song.patterns);
				movePt3EnvelopeSlides(song.patterns);
			}
			return song.patterns;
		});
		this.songs = project.songs;
		this.patternOrder = project.patternOrder;
		const maxLoop = Math.max(0, project.patternOrder.length - 1);
		this.loopPointId = Math.min(Math.max(0, project.loopPointId), maxLoop);
		this.patternOrderColors = project.patternOrderColors ?? {};
		this.tables = project.tables;
		this.instruments = project.instruments;
		if (this.pt3Mode) renameDefaultItems(this, true);
		this.splitBanks();
		if (this.pt3Mode && this.songs.length > 1) this.enableIndependentOrders();
		else for (const song of this.songs) song.sequence = undefined;
		this.fitPt3EffectColumns();
		this.touchSongs();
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
			this.getTempo(),
			this.notes
		);
	}

	removeSong(index: number): void {
		if (!this.songs[index]) return;
		const wasPt3Mode = this.pt3Mode;
		undoRedoStore.clear();
		if (this.independentOrders) this.keepSongInfoWithout(index);
		this.songs = this.songs.filter((_, i) => i !== index);
		this.patterns = this.patterns.filter((_, i) => i !== index);
		if (this.hasSongBanks) {
			this.instruments = removeSongBank(this.instruments, index);
			this.tables = removeSongBank(this.tables, index);
		}
		if (this.songs.length === 1) this.shareOnlySongData();
		this.instruments = filterInstrumentsForActiveChipTypes(this.songs, this.instruments);
		if (wasPt3Mode && !this.pt3Mode) renameDefaultItems(this, false);
		channelMuteStore.removeChip(index);
	}

	private keepSongInfoWithout(removedIndex: number): void {
		const [leader, ...others] = this.songs
			.map((song, index) => ({ song, info: this.songInfo(index) }))
			.filter((_, index) => index !== removedIndex);
		if (!leader) return;
		const { title, author } = leader.info;
		this.settings = { ...this.settings, title, author };
		leader.song.title = undefined;
		leader.song.author = undefined;
		for (const { song, info } of others) {
			song.title = info.title === title ? undefined : info.title;
			song.author = info.author === author ? undefined : info.author;
		}
	}

	private shareOnlySongData(): void {
		const [song] = this.songs;
		if (song.sequence) {
			const { patternOrder, loopPointId, patternOrderColors, initialSpeed } = song.sequence;
			song.sequence = undefined;
			this.patternOrder = patternOrder;
			this.loopPointId = loopPointId;
			this.patternOrderColors = patternOrderColors;
			this.settings = { ...this.settings, initialSpeed };
		}
		if (this.hasSongBanks) {
			this.instruments = shareSongBank(this.instruments);
			this.tables = shareSongBank(this.tables);
		}
	}

	setupForChip(chipType: string): ChipSetup | undefined {
		return [this.songs[this.activeSongIndex], ...this.songs]
			.flatMap((song) => song?.setups ?? [])
			.find((setup) => setup.chipType === chipType);
	}

	canAddSong({ chipType }: Pick<Song, 'chipType'>): boolean {
		if (!this.pt3Mode) return true;
		return chipType === 'ay' && this.songs.length < MAX_PT3_SONGS;
	}

	addSong(song: Song): void {
		if (!this.canAddSong(song)) return;
		undoRedoStore.clear();
		if (this.pt3Mode) {
			song.setSetting(PT3_MODE_SETTING, true);
			this.disableEnvelopePitchDithering(song, song.patterns);
		}
		this.followEnvelopePitchDithering(song);
		if (this.songs.length > 0 && this.songs[0].interruptFrequency > 0) {
			song.setInterruptFrequency(this.songs[0].interruptFrequency);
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
		if (this.pt3Mode) {
			this.splitBanks();
			this.enableIndependentOrders();
			this.fitPt3EffectColumns();
		}
		for (const { chipType } of song.setups) this.ensureDefaultInstrumentForChip(chipType);
	}

	private followEnvelopePitchDithering(song: Song): void {
		const existing = this.songs.flatMap(({ setups }) => setups);
		for (const setup of song.setups) {
			if (setup.chipType !== 'ay') continue;
			const peer = existing.find(({ settingsScope }) => settingsScope === setup.settingsScope);
			if (!peer) continue;
			setup.setSetting(
				'envelopePitchDithering',
				peer.getSetting('envelopePitchDithering') === true
			);
		}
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
