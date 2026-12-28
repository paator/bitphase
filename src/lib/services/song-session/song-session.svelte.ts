import { untrack } from 'svelte';
import { undoRedoStore } from '../../stores/undo-redo.svelte';
import { patternEditingChip } from '../../chips/ay/pt3-pattern-editing';
import type { ChipProcessor } from '../../chips/base/processor';
import type { Pattern } from '../../models/song';
import { editorStateStore } from '../../stores/editor-state.svelte';
import { playbackStore } from '../../stores/playback.svelte';
import { projectStore } from '../../stores/project.svelte';
import { combinedOctaveRange } from '../../utils/note-utils';
import { itemsForSong } from '../../utils/song-bank';
import type { AudioService } from '../audio/audio-service';
import { findLastSpeedCommand } from '../audio/playback-speed';
import {
	transportPlayFromCursor,
	transportPlayFromPosition,
	transportPlayPattern,
	transportTogglePlayback,
	type SongTransportTarget
} from '../audio/song-transport';
import { filterInstrumentsForChip } from '../instrument/instrument-filter';
import { PatternService } from '../pattern/pattern-service';
import {
	buildPatternSessionCarry,
	createPatternSessionTransport
} from '../pattern/pattern-session-transport';
import { LaneFollower } from '../playback/lane-follower';
import {
	SequenceClock,
	alignSequencePosition,
	type SequencePosition
} from '../playback/sequence-clock';
import { hardwareChannelLabels } from './hardware-channels';
import { PlaybackFollower } from './playback-follower';

function clampIndex(index: number, length: number): number {
	return length <= 0 ? 0 : Math.min(Math.max(index, 0), length - 1);
}

/**
 * The open song's position and playback, shared by every layout of the app.
 *
 * Songs normally share one order and one position. PT3 projects can give each song its own order,
 * and then every song is a separate lane. `laneOf` hides that difference from the screens.
 */
export class SongSession {
	activeSongIndex = $state(0);
	chipProcessors = $state.raw<ChipProcessor[]>([]);

	private orderIndices = $state<number[]>([0]);
	private rows = $state<number[]>([0]);
	private columns = $state<number[]>([]);
	// Horizontal scrolling belongs to each chip, even when they share an order.
	phoneScroll = new Map<number, number>();
	editorRevision = $state(0);
	private readonly followers: PlaybackFollower[] = [];
	private laneFollower = new LaneFollower();

	constructor(private readonly audio: AudioService) {}

	/** Starts the effects behind the session. Call it once, while a component initializes. */
	attach(): void {
		$effect.pre(() => {
			projectStore.activeSongIndex = this.activeSongIndex;
		});

		$effect(() => {
			if (this.chipProcessors.length === 0) return;
			const range = combinedOctaveRange(
				this.chipProcessors.map((processor) => processor.chip.schema.octaveRange)
			);
			untrack(() => editorStateStore.setOctaveRange(range));
		});

		$effect(() =>
			undoRedoStore.onFeedback(({ selection }) => {
				if (!selection) return;
				const index = selection.songIndex ?? this.activeSongIndex;
				if (!projectStore.songs[index]) return;
				if (selection.patternOrderIndex !== undefined) {
					this.setOrderIndex(index, selection.patternOrderIndex);
					this.holdOrder(index, this.orderIndex(index));
				}
				if (selection.row !== undefined) this.setRow(index, selection.row);
				if (selection.column !== undefined) this.setColumn(index, selection.column);
			})
		);

		$effect(() => this.alignLanes());

		$effect(() => {
			for (const lane of this.lanes) {
				const clamped = clampIndex(
					this.orderIndices[lane] ?? 0,
					projectStore.orderForSong(lane).patternOrder.length
				);
				if (this.orderIndices[lane] !== clamped) this.orderIndices[lane] = clamped;
			}
		});

		$effect(() => {
			const lane = this.laneOf(this.activeSongIndex);
			const length = this.patternAt(lane)?.length;
			if (length !== undefined && this.row(lane) >= length) {
				this.setRow(lane, Math.max(0, length - 1));
			}
		});

		$effect(() => {
			// The chips need their tuning and instruments before a preview, not only before a song.
			const songs = this.chipProcessors.map((_, index) => projectStore.songs[index]);
			for (const song of songs) void song?.tuningTable;
			untrack(() => {
				if (this.audio.playing) return;
				this.chipProcessors.forEach((processor, index) => {
					if (songs[index]) this.sendChipSetup(processor, index);
				});
			});
		});

		$effect(() => {
			const independent = projectStore.independentOrders;
			const orders = this.chipProcessors.map((_, index) => projectStore.orderForSong(index));
			if (this.audio.getPlayPatternId() !== null) return;
			this.chipProcessors.forEach((processor, index) => {
				const { patternOrder, loopPointId } = orders[index];
				processor.updateOrder([...patternOrder], loopPointId, independent);
			});
		});

		$effect(() => {
			this.chipProcessors.forEach((processor, index) =>
				processor.setCallbacks(
					(row, orderIndex) => {
						if (this.laneOf(index) === index) {
							this.follower(index).receive(row, orderIndex);
						}
					},
					(orderIndex) => this.sendRequestedPattern(processor, index, orderIndex)
				)
			);
		});

		$effect(() => this.followPositions());

		$effect(() => {
			const catchUp = () => {
				if (document.hidden) return;
				for (const follower of this.followers) follower?.applyPending();
			};
			window.addEventListener('focus', catchUp);
			document.addEventListener('visibilitychange', catchUp);
			return () => {
				window.removeEventListener('focus', catchUp);
				document.removeEventListener('visibilitychange', catchUp);
				for (const follower of this.followers) follower?.dispose();
			};
		});
	}

	syncChipProcessors(): void {
		const next = this.audio.chipProcessors;
		if (
			next.length === this.chipProcessors.length &&
			next.every((processor, index) => processor === this.chipProcessors[index])
		)
			return;
		this.chipProcessors = [...next];
	}

	reset(): void {
		this.activeSongIndex = 0;
		this.orderIndices = [0];
		this.rows = [0];
		this.columns = [];
		this.phoneScroll = new Map();
		this.editorRevision++;
		for (const follower of this.followers) follower?.dispose();
		this.followers.length = 0;
		this.laneFollower = new LaneFollower();
	}

	column(songIndex: number): number {
		return this.columns[songIndex] ?? 0;
	}

	setColumn(songIndex: number, column: number): void {
		this.columns[songIndex] = column;
	}

	get lanes(): number[] {
		return projectStore.independentOrders ? projectStore.songs.map((_, index) => index) : [0];
	}

	laneOf(songIndex: number): number {
		return projectStore.independentOrders ? songIndex : 0;
	}

	orderIndex(songIndex: number): number {
		const lane = this.laneOf(songIndex);
		return clampIndex(
			this.orderIndices[lane] ?? 0,
			projectStore.orderForSong(lane).patternOrder.length
		);
	}

	setOrderIndex(songIndex: number, orderIndex: number): void {
		this.orderIndices[this.laneOf(songIndex)] = orderIndex;
	}

	row(songIndex: number): number {
		return this.rows[this.laneOf(songIndex)] ?? 0;
	}

	setRow(songIndex: number, row: number): void {
		this.rows[this.laneOf(songIndex)] = row;
	}

	/** Call after the user picks an order position, so that playback moves there too. */
	jumpToOrder(songIndex: number, orderIndex: number, immediate = true): void {
		this.follower(this.laneOf(songIndex)).jumpTo(orderIndex, immediate);
	}

	/** Ignores late playback updates for other order positions after the cursor moved. */
	holdOrder(songIndex: number, orderIndex: number): void {
		this.follower(this.laneOf(songIndex)).discardPending(orderIndex);
	}

	/** Finds a pattern of a song, and adds an empty one if the order names a missing pattern. */
	ensurePattern(songIndex: number, patternId: number): Pattern | undefined {
		const patterns = projectStore.patterns[songIndex] ?? [];
		const song = projectStore.songs[songIndex];
		const schema = song?.getSchema() ?? this.chipProcessors[songIndex]?.chip.schema;
		if (!song || !schema) return patterns.find((pattern) => pattern.id === patternId);
		const { pattern, newPatterns } = PatternService.findOrCreatePattern(
			patterns,
			patternId,
			schema,
			song.getEffectiveChannelLabels(),
			song.defaultPatternLength ?? projectStore.getDefaultPatternLength()
		);
		if (newPatterns !== patterns) projectStore.updatePatterns(songIndex, newPatterns);
		return pattern;
	}

	get playing(): boolean {
		return this.audio.playing;
	}

	stop(): void {
		this.audio.stop();
	}

	/** Starts at the top of the current pattern. */
	togglePlayback(songIndex = this.activeSongIndex): void {
		transportTogglePlayback(this.transport(songIndex));
	}

	playFromCursor(songIndex = this.activeSongIndex): void {
		transportPlayFromCursor(this.transport(songIndex));
	}

	playPattern(songIndex = this.activeSongIndex): void {
		transportPlayPattern(this.transport(songIndex));
	}

	playFromPosition(orderIndex: number, row: number, songIndex = this.activeSongIndex): void {
		transportPlayFromPosition(this.transport(songIndex), orderIndex, row);
	}

	moveToBeginning(songIndex = this.activeSongIndex): void {
		this.follower(this.laneOf(songIndex)).armAt(0, 0);
	}

	pause(songIndex = this.activeSongIndex): void {
		const follower = this.follower(this.laneOf(songIndex));
		follower.cancelSeek();
		this.audio.stop();
		follower.clearGate();
	}

	private patternAt(songIndex: number): Pattern | undefined {
		const id = projectStore.orderForSong(songIndex).patternOrder[this.orderIndex(songIndex)];
		return projectStore.patterns[songIndex]?.find((pattern) => pattern.id === id);
	}

	private follower(lane: number): PlaybackFollower {
		const existing = this.followers[lane];
		if (existing) return existing;
		const session = this;
		return (this.followers[lane] = new PlaybackFollower({
			get orderIndex() {
				return session.orderIndex(lane);
			},
			set orderIndex(orderIndex) {
				session.setOrderIndex(lane, orderIndex);
			},
			get row() {
				return session.row(lane);
			},
			set row(row) {
				session.setRow(lane, row);
			},
			isPlaying: () => session.audio.playing,
			isPatternOnly: () => session.audio.getPlayPatternId() !== null,
			restartPlayback: () => {
				session.audio.stop();
				session.togglePlayback(lane);
			}
		}));
	}

	private clock(lane: number): SequenceClock {
		return new SequenceClock(
			projectStore.patterns[lane] ?? [],
			projectStore.orderForSong(lane)
		);
	}

	private alignedPosition(
		lane: number,
		leader: number,
		position: SequencePosition
	): SequencePosition {
		if (lane === leader) return position;
		return alignSequencePosition(this.clock(leader), this.clock(lane), position);
	}

	private followPositions(): void {
		const playing = playbackStore.isPlaying;
		const positions = this.lanes.map((lane) => this.orderIndex(lane));
		untrack(() =>
			positions.forEach((orderIndex, lane) =>
				this.follower(lane).orderIndexChanged(orderIndex, playing)
			)
		);
	}

	private alignLanes(): void {
		if (!projectStore.independentOrders) return;
		const positions = this.lanes.map((lane) => ({
			orderIndex: this.orderIndex(lane),
			row: this.row(lane)
		}));
		if (playbackStore.isPlaying) {
			this.laneFollower.remember(positions);
			return;
		}
		const leader = this.activeSongIndex;
		untrack(() => {
			const aligned = this.laneFollower.follow(leader, positions, (lane, origin) =>
				this.alignedPosition(lane, leader, origin)
			);
			aligned.forEach(({ orderIndex, row }, lane) => {
				if (positions[lane].orderIndex !== orderIndex) this.setOrderIndex(lane, orderIndex);
				if (positions[lane].row !== row) this.setRow(lane, row);
			});
		});
	}

	private sendRequestedPattern(
		processor: ChipProcessor,
		songIndex: number,
		orderIndex: number
	): void {
		const { patternOrder } = projectStore.orderForSong(songIndex);
		const loopedId = this.audio.getPlayPatternId();
		const patternId = loopedId ?? patternOrder[orderIndex];
		if (patternId === undefined) return;
		const song = projectStore.songs[songIndex];
		const patterns = projectStore.patterns[songIndex] ?? [];
		const pattern =
			patterns.find(({ id }) => id === patternId) ??
			PatternService.createEmptyPattern(
				patternId,
				song?.getSchema() ?? processor.chip.schema,
				song?.getEffectiveChannelLabels(),
				song?.defaultPatternLength ?? projectStore.getDefaultPatternLength(),
				patterns
			);
		processor.sendRequestedPattern(pattern, loopedId !== null ? 0 : orderIndex);
	}

	private sendChipSetup(processor: ChipProcessor, songIndex: number): void {
		const song = projectStore.songs[songIndex];
		processor.sendVirtualChannelConfig(
			song.virtualChannelMap ?? {},
			hardwareChannelLabels(this.chipProcessors, songIndex).length,
			song.virtualChannelRoles ?? {}
		);
		processor.sendInitTables(itemsForSong(projectStore.tables, songIndex));
		processor.sendInitTuningTable(song.tuningTable);
		processor.sendInitInstruments(
			filterInstrumentsForChip(projectStore.instruments, processor.chip.type, songIndex)
		);
	}

	private prepareChips(patternOnly: boolean): void {
		if (projectStore.independentOrders) {
			this.chipProcessors.forEach((processor, index) => {
				if (!projectStore.songs[index]) return;
				const { patternOrder, loopPointId } = projectStore.orderForSong(index);
				processor.updateOrder([...patternOrder], loopPointId, true);
				this.sendChipSetup(processor, index);
				const pattern = this.patternAt(index);
				if (pattern) processor.sendInitPattern(pattern, this.orderIndex(index));
			});
			return;
		}

		const { patternOrder, loopPointId } = projectStore;
		const orderIndex = this.orderIndex(0);
		const patternId = patternOrder[orderIndex];
		if (patternOnly) {
			this.audio.setPlayPatternRestoreOrder([...patternOrder], patternId, loopPointId);
			this.audio.updateOrder([patternId], 0);
		}
		this.chipProcessors.forEach((processor, index) => {
			const patterns = projectStore.patterns[index];
			if (!projectStore.songs[index] || !patterns) return;
			this.sendChipSetup(processor, index);
			const pattern = patterns.find(({ id }) => id === patternId);
			if (pattern) processor.sendInitPattern(pattern, patternOnly ? 0 : orderIndex);
		});
		if (!patternOnly) this.audio.updateOrder(patternOrder, loopPointId);
	}

	private speedAt(orderIndex: number, row: number): number | null {
		if (projectStore.songs.length === 0) return null;
		const command = findLastSpeedCommand(
			projectStore.patterns,
			projectStore.patternOrder,
			orderIndex,
			row,
			projectStore.tables
		);
		return command?.speed ?? projectStore.getInitialSpeed();
	}

	private transport(songIndex: number): SongTransportTarget {
		const independent = projectStore.independentOrders;
		const processors = this.chipProcessors;
		const follower = this.follower(this.laneOf(songIndex));
		const { patternOrder } = projectStore.orderForSong(songIndex);
		const currentPattern = () => {
			const patternId = patternOrder[this.orderIndex(songIndex)];
			return patternId === undefined ? undefined : this.ensurePattern(songIndex, patternId);
		};
		const laneSpeed = (index: number) => projectStore.orderForSong(index).initialSpeed;
		let patternOnly = false;

		return createPatternSessionTransport({
			audioReady: () => !!processors[songIndex]?.isAudioNodeAvailable(),
			hasPattern: () => currentPattern() !== undefined,
			playing: () => this.audio.playing,
			orderIndex: () => this.orderIndex(songIndex),
			row: () => this.row(songIndex),
			stop: () => this.audio.stop(),
			playFromRow: (row, order, getSpeed, options) => {
				if (!independent) {
					this.audio.playFromRow(row, order, getSpeed, options);
					return;
				}
				const orderIndex = patternOnly ? this.orderIndex(songIndex) : order;
				const origin = { orderIndex, row };
				for (const lane of this.lanes) {
					if (lane === songIndex) continue;
					const start = this.alignedPosition(lane, songIndex, origin);
					this.follower(lane).armAt(start.orderIndex, start.row);
				}
				this.audio.playFromRow(row, orderIndex, getSpeed, {
					...options,
					getPositionForChip: (index) => this.alignedPosition(index, songIndex, origin),
					loopTicks: patternOnly
						? this.clock(songIndex).patternTicks(orderIndex)
						: undefined
				});
			},
			initPlayback: () => this.prepareChips(false),
			initPlayPattern: () => {
				patternOnly = true;
				this.prepareChips(true);
			},
			getSpeedForChip: independent
				? laneSpeed
				: () => this.speedAt(this.orderIndex(0), this.row(0)),
			getSpeedForPlayPattern: independent
				? laneSpeed
				: () => this.speedAt(this.orderIndex(0), 0),
			fallbackSpeed: () => projectStore.getInitialSpeed(),
			buildCarry: (orderIndex, startRow) =>
				independent
					? {
							getCarryForChip: (index) => {
								if (!processors[index] || !projectStore.songs[index]) return null;
								const start = this.alignedPosition(index, songIndex, {
									orderIndex,
									row: startRow
								});
								return this.laneCarry(index, start) ?? null;
							}
						}
					: this.sharedCarry(songIndex, orderIndex, startRow),
			follow: follower,
			playPatternBacktrackOrderIndex: () => {
				if (independent) return this.orderIndex(songIndex);
				const pattern = currentPattern();
				if (!pattern || this.audio.getPlayPatternId() === null) return 0;
				return Math.max(0, patternOrder.indexOf(pattern.id));
			}
		});
	}

	private carryChip(songIndex: number) {
		const song = projectStore.songs[songIndex];
		return {
			schema: patternEditingChip(this.chipProcessors[songIndex].chip, song).schema,
			virtualChannelMap: song?.virtualChannelMap ?? {},
			patternById: (patternId: number) =>
				(projectStore.patterns[songIndex] ?? []).find(({ id }) => id === patternId)
		};
	}

	private laneCarry(lane: number, start: SequencePosition) {
		const chip = this.carryChip(lane);
		return buildPatternSessionCarry({
			singleChip: true,
			songIndex: 0,
			patternsBySong: [projectStore.patterns[lane] ?? []],
			patternOrder: projectStore.orderForSong(lane).patternOrder,
			tables: projectStore.tables,
			orderIndex: start.orderIndex,
			startRow: start.row,
			focusSchema: chip.schema,
			focusVirtualChannelMap: chip.virtualChannelMap,
			focusPatternById: chip.patternById,
			chips: []
		}).carry;
	}

	private sharedCarry(songIndex: number, orderIndex: number, startRow: number) {
		const focus = this.carryChip(songIndex);
		return buildPatternSessionCarry({
			singleChip: this.chipProcessors.length <= 1,
			songIndex,
			patternsBySong: projectStore.patterns,
			patternOrder: projectStore.patternOrder,
			tables: projectStore.tables,
			orderIndex,
			startRow,
			focusSchema: focus.schema,
			focusVirtualChannelMap: focus.virtualChannelMap,
			focusPatternById: (patternId) => this.ensurePattern(songIndex, patternId),
			chips: this.chipProcessors.map((_, index) => this.carryChip(index))
		});
	}
}
