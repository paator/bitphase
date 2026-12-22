<script lang="ts">
	import { itemsForSong } from '../../utils/song-bank';
	import type { Pattern } from '../../models/song';
	import type { Chip } from '../../chips/types';
	import type { Table } from '../../models/project';
	import { playbackStore } from '../../stores/playback.svelte';
	import { projectStore } from '../../stores/project.svelte';
	import {
		getChannelEffectColumnLabel,
		isChannelEffectFieldKey,
		isEffectFieldKey,
		resolveSchemaField
	} from '../../chips/base/channel-effect-columns';
	import { describePatternEffect, getEffectFromPattern } from '../../chips/base/effect-status';
	import { createTempoRowClock } from '../../services/playback/tempo-row-frames';

	let {
		songIndex,
		selectedRow,
		selectedFieldKey,
		selectedChannelIndex,
		currentPatternOrderIndex,
		chip
	}: {
		songIndex: number;
		selectedRow: number;
		selectedFieldKey: string | null;
		selectedChannelIndex: number;
		currentPatternOrderIndex: number;
		chip: Chip;
	} = $props();

	const TIMELINE_SONG_INDEX = 0;

	const patternLists = $derived(
		projectStore.independentOrders
			? [projectStore.patterns[songIndex] ?? []]
			: projectStore.patterns
	);
	const patternOrder = $derived(projectStore.orderForSong(songIndex).patternOrder);
	const activePatterns = $derived(projectStore.patterns[songIndex] ?? []);
	const timelinePatterns = $derived(patternLists[TIMELINE_SONG_INDEX] ?? []);
	const tables = $derived(itemsForSong(projectStore.tables ?? [], songIndex));
	const speed = $derived(projectStore.orderForSong(songIndex).initialSpeed);
	const interruptFrequency = $derived(projectStore.getInterruptFrequency());
	const tempo = $derived(projectStore.getTempo());
	const pattern = $derived(
		activePatterns.find((p) => p.id === patternOrder[currentPatternOrderIndex]) ?? null
	);
	const timelinePatternAtOrder = $derived(
		timelinePatterns.find((p) => p.id === patternOrder[currentPatternOrderIndex]) ?? null
	);
	const timelineRowForDisplay = $derived(
		timelinePatternAtOrder && timelinePatternAtOrder.length > 0
			? Math.min(selectedRow, timelinePatternAtOrder.length - 1)
			: 0
	);

	const schema = $derived(chip.schema);

	function getTableById(tables: Table[], id: number): Table | undefined {
		return tables.find((t) => t.id === id);
	}

	function advanceSpeedTablePosition(position: number, table: Table): number {
		let next = position + 1;
		if (next >= table.rows.length) {
			next = table.loop >= 0 && table.loop < table.rows.length ? table.loop : 0;
		}
		return next;
	}

	function getFirstNonZeroSpeedTablePosition(table: Table): number {
		let position = 0;
		while (position < table.rows.length && (table.rows[position] ?? 0) <= 0) {
			position++;
		}
		return position >= table.rows.length ? 0 : position;
	}

	const helpMessage = $derived.by(() => {
		if (!pattern || selectedRow < 0 || selectedRow >= pattern.length || !selectedFieldKey) {
			return '';
		}

		const field = resolveSchemaField(schema, selectedFieldKey);
		if (!field) {
			return '';
		}

		const columnHelp = chip.hints.patternColumnHelp?.(selectedFieldKey);
		if (columnHelp) return columnHelp;

		const fieldType = field.type;

		if (fieldType === 'note') {
			return 'Note: Enter a note. You can enter OFF to stop playback, or RELEASE to jump to the instrument release.';
		}

		if (selectedFieldKey === 'instrument') {
			return 'Instrument: Select an instrument number. Base 36: (01-ZZ). Empty (..) means no instrument.';
		}

		if (selectedFieldKey === 'table') {
			return 'Table: Select a table number. Base 36: (0-9, A-Z).';
		}

		if (isChannelEffectFieldKey(selectedFieldKey)) {
			const label = getChannelEffectColumnLabel(selectedFieldKey) ?? 'Effect';
			return `${label}: Enter effect command (e.g., A137, S.03, P30F). Check effects list for available commands.`;
		}

		if (field.storesEffect) {
			return 'Effect: Enter effect command (e.g., A137, S.03, P30F). Check effects list for available commands.';
		}

		if (field.noteEquivalent) {
			return `Period: Set the period value. Hex: (0-${'F'.repeat(field.length)}).`;
		}

		if (field.amplitude) {
			return 'Volume: Set channel volume (1-F), 0 = mute, . = keep previous.';
		}

		if (fieldType === 'hex') {
			return `Hex value: Enter hexadecimal value (0-${'F'.repeat(field.length)}).`;
		}

		if (fieldType === 'symbol') {
			return `Symbol: Enter symbol value (0-9, A-Z).`;
		}

		return '';
	});

	const effectHint = $derived.by(() => {
		if (playbackStore.isPlaying) {
			return '';
		}
		if (
			!pattern ||
			selectedRow < 0 ||
			selectedRow >= pattern.length ||
			!selectedFieldKey ||
			!isEffectFieldKey(selectedFieldKey, schema)
		) {
			return '';
		}

		const effect = getEffectFromPattern(
			pattern,
			selectedRow,
			selectedFieldKey,
			selectedChannelIndex,
			schema
		);
		return describePatternEffect(effect, chip.hints) ?? '';
	});

	const patternRowFieldHint = $derived.by(() => {
		if (playbackStore.isPlaying) return '';
		if (!pattern || selectedRow < 0 || selectedRow >= pattern.length) return '';
		const describe = chip.hints.describePatternRowField;
		if (!selectedFieldKey || !describe) return '';
		const value = pattern.patternRows[selectedRow]?.[selectedFieldKey];
		return describe(selectedFieldKey, value) ?? '';
	});

	function patternsAtOrderIndex(
		lists: Pattern[][],
		order: number[],
		orderIdx: number
	): Pattern[] {
		const out: Pattern[] = [];
		if (orderIdx >= order.length) return out;
		const id = order[orderIdx];
		for (const songPatterns of lists) {
			const p = songPatterns.find((x) => x.id === id);
			if (p) out.push(p);
		}
		return out;
	}

	function findSpeedEffectOnRow(
		pattern: Pattern,
		rowIdx: number
	): { parameter: number; tableIndex?: number } | null {
		const SPEED_EFFECT_TYPE = 'S'.charCodeAt(0);
		let effect: { parameter: number; tableIndex?: number } | null = null;
		for (const channel of pattern.channels) {
			const row = channel.rows[rowIdx];
			for (const slot of row?.effects ?? []) {
				if (!slot || slot.effect !== SPEED_EFFECT_TYPE) continue;
				effect = slot;
			}
		}
		return effect;
	}

	function getRowSpeedWithTables(
		patternsAtOrder: Pattern[],
		rowIdx: number,
		currentSpeed: number,
		speedTableId: number,
		speedTablePosition: number,
		tables: Table[]
	): { speed: number; nextTableId: number; nextTablePosition: number } {
		let effect: { parameter: number; tableIndex?: number } | null = null;
		for (const pattern of patternsAtOrder) {
			if (rowIdx < 0 || rowIdx >= pattern.length) continue;
			const e = findSpeedEffectOnRow(pattern, rowIdx);
			if (e) effect = e;
		}

		if (effect?.tableIndex !== undefined && effect.tableIndex >= 0) {
			const table = getTableById(tables, effect.tableIndex);
			if (!table?.rows?.length) {
				return {
					speed: currentSpeed,
					nextTableId: -1,
					nextTablePosition: 0
				};
			}
			const position = getFirstNonZeroSpeedTablePosition(table);
			const speedValue = table.rows[position] ?? 0;
			const nextPosition = advanceSpeedTablePosition(position, table);
			return {
				speed: speedValue > 0 ? speedValue : currentSpeed,
				nextTableId: effect.tableIndex,
				nextTablePosition: nextPosition
			};
		}

		if (effect && effect.parameter > 0) {
			return {
				speed: effect.parameter,
				nextTableId: -1,
				nextTablePosition: 0
			};
		}

		if (speedTableId >= 0) {
			const table = getTableById(tables, speedTableId);
			if (table?.rows?.length) {
				const speedValue = table.rows[speedTablePosition] ?? 0;
				const nextPosition = advanceSpeedTablePosition(speedTablePosition, table);
				return {
					speed: speedValue > 0 ? speedValue : currentSpeed,
					nextTableId: speedTableId,
					nextTablePosition: nextPosition
				};
			}
		}

		return {
			speed: currentSpeed,
			nextTableId: speedTableId,
			nextTablePosition: speedTablePosition
		};
	}

	function calculateTimeToPosition(
		patternOrder: number[],
		patternLists: Pattern[][],
		tables: Table[],
		targetPatternOrderIndex: number,
		targetRow: number,
		initialSpeed: number,
		interruptFrequency: number,
		tempo: number
	): number {
		let totalTime = 0;
		let currentSpeed = initialSpeed;
		let speedTableId = -1;
		let speedTablePosition = 0;
		const clock = createTempoRowClock(tempo, interruptFrequency);

		for (let orderIdx = 0; orderIdx <= targetPatternOrderIndex; orderIdx++) {
			if (orderIdx >= patternOrder.length) break;

			const patternsAtOrder = patternsAtOrderIndex(patternLists, patternOrder, orderIdx);
			const leader = patternsAtOrder[TIMELINE_SONG_INDEX] ?? patternsAtOrder[0] ?? null;
			if (!leader) continue;

			const maxRow = orderIdx === targetPatternOrderIndex ? targetRow : leader.length - 1;

			for (let rowIdx = 0; rowIdx <= maxRow; rowIdx++) {
				const result = getRowSpeedWithTables(
					patternsAtOrder,
					rowIdx,
					currentSpeed,
					speedTableId,
					speedTablePosition,
					tables
				);
				currentSpeed = result.speed;
				speedTableId = result.nextTableId;
				speedTablePosition = result.nextTablePosition;

				totalTime += clock.secondsForSpeed(currentSpeed);
			}
		}

		return totalTime;
	}

	const currentTime = $derived.by(() => {
		if (!timelinePatternAtOrder || patternOrder.length === 0) {
			return 0;
		}

		return calculateTimeToPosition(
			patternOrder,
			patternLists,
			tables,
			currentPatternOrderIndex,
			timelineRowForDisplay,
			speed,
			interruptFrequency,
			tempo
		);
	});

	let baseTime = $state(0);
	let baseTimestamp = $state(0);

	$effect(() => {
		timelineRowForDisplay;
		currentPatternOrderIndex;
		playbackStore.isPlaying;
		baseTime = currentTime;
		baseTimestamp = Date.now();
	});

	function formatTime(seconds: number): string {
		const minutes = Math.floor(seconds / 60);
		const secs = Math.floor(seconds % 60);
		return `${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
	}

	function calculateSampleCounter(
		patternOrder: number[],
		patternLists: Pattern[][],
		tables: Table[],
		targetPatternOrderIndex: number,
		targetRow: number,
		initialSpeed: number
	): number {
		let totalSamples = 0;
		let currentSpeed = initialSpeed;
		let speedTableId = -1;
		let speedTablePosition = 0;

		for (let orderIdx = 0; orderIdx <= targetPatternOrderIndex; orderIdx++) {
			if (orderIdx >= patternOrder.length) break;

			const patternsAtOrder = patternsAtOrderIndex(patternLists, patternOrder, orderIdx);
			const leader = patternsAtOrder[TIMELINE_SONG_INDEX] ?? patternsAtOrder[0] ?? null;
			if (!leader) continue;

			const maxRow = orderIdx === targetPatternOrderIndex ? targetRow : leader.length - 1;

			for (let rowIdx = 0; rowIdx <= maxRow; rowIdx++) {
				const result = getRowSpeedWithTables(
					patternsAtOrder,
					rowIdx,
					currentSpeed,
					speedTableId,
					speedTablePosition,
					tables
				);
				currentSpeed = result.speed;
				speedTableId = result.nextTableId;
				speedTablePosition = result.nextTablePosition;
				totalSamples += result.speed;
			}
		}

		return totalSamples;
	}

	const sampleCounter = $derived.by(() => {
		if (!timelinePatternAtOrder || patternOrder.length === 0) {
			return 0;
		}

		return calculateSampleCounter(
			patternOrder,
			patternLists,
			tables,
			currentPatternOrderIndex,
			timelineRowForDisplay,
			speed
		);
	});

	const maxSampleCounter = $derived.by(() => {
		if (patternOrder.length === 0) {
			return 0;
		}

		const lastPatternIndex = patternOrder.length - 1;
		const lastPatternId = patternOrder[lastPatternIndex];
		const lastPattern = timelinePatterns.find((p) => p.id === lastPatternId);
		if (!lastPattern) {
			return 0;
		}

		return calculateSampleCounter(
			patternOrder,
			patternLists,
			tables,
			lastPatternIndex,
			lastPattern.length - 1,
			speed
		);
	});

	const maxTime = $derived.by(() => {
		void playbackStore.isPlaying;
		if (patternOrder.length === 0) {
			return 0;
		}

		const lastPatternIndex = patternOrder.length - 1;
		const lastPatternId = patternOrder[lastPatternIndex];
		const lastPattern = timelinePatterns.find((p) => p.id === lastPatternId);
		if (!lastPattern) {
			return 0;
		}

		return calculateTimeToPosition(
			patternOrder,
			patternLists,
			tables,
			lastPatternIndex,
			lastPattern.length - 1,
			speed,
			interruptFrequency,
			tempo
		);
	});

	const displayedTime = $derived.by(() => {
		if (!playbackStore.isPlaying) return currentTime;
		const elapsed = baseTime + (Date.now() - baseTimestamp) / 1000;
		return Math.min(elapsed, maxTime);
	});
</script>

<div
	class="flex h-6 items-center gap-4 border-t border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] px-4 text-xs text-[var(--color-app-text-muted)]">
	<div class="flex min-w-0 flex-1 items-center gap-4">
		<div class="min-w-0 flex-1 truncate">
			{helpMessage || '=== Ready ==='}
		</div>
		{#if effectHint || patternRowFieldHint}
			<div class="shrink-0 text-[var(--color-app-text-secondary)]">
				{effectHint || patternRowFieldHint}
			</div>
		{/if}
	</div>
	<div class="shrink-0">
		Tick: {sampleCounter} / {maxSampleCounter}
	</div>
	<div class="shrink-0">
		Time: {formatTime(displayedTime)} / {formatTime(maxTime)}
	</div>
</div>
