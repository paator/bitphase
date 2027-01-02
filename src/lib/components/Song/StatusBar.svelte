<script lang="ts">
	import { itemsForSong } from '../../utils/song-bank';
	import type { Pattern } from '../../models/song';
	import type { Chip } from '../../chips/types';
	import { playbackStore } from '../../stores/playback.svelte';
	import { projectStore } from '../../stores/project.svelte';
	import {
		getChannelEffectColumnLabel,
		isChannelEffectFieldKey,
		isEffectFieldKey,
		resolveSchemaField
	} from '../../chips/base/channel-effect-columns';
	import { fieldMaxValue } from '../../chips/base/field-range';
	import { describePatternEffect, getEffectFromPattern } from '../../chips/base/effect-status';
	import { formatTime } from '../../utils/format-time';
	import { SongTimeline } from '../../services/playback/song-timeline';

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
			return 'Note: OFF stops the note, RELEASE jumps to the instrument release, 0-0 is the lowest pitch, H-H the highest.';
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
			return `Volume: Set channel volume (1-${fieldMaxValue(field).toString(16).toUpperCase()}), 0 = mute, . = keep previous.`;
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
		return (
			describe(selectedFieldKey, value, projectStore.songs[songIndex]?.setupForGlobals()) ??
			''
		);
	});

	const timeline = $derived(
		new SongTimeline({
			patternsBySong: patternLists,
			patternOrder,
			tables,
			initialSpeed: speed,
			interruptFrequency,
			tempo
		})
	);
	const currentMoment = $derived(
		timelinePatternAtOrder
			? timeline.endOf(currentPatternOrderIndex, timelineRowForDisplay)
			: { ticks: 0, seconds: 0 }
	);
	const currentTime = $derived(currentMoment.seconds);
	const sampleCounter = $derived(currentMoment.ticks);
	const maxSampleCounter = $derived(timeline.total.ticks);
	const maxTime = $derived(timeline.total.seconds);

	let baseTime = $state(0);
	let baseTimestamp = $state(0);

	$effect(() => {
		timelineRowForDisplay;
		currentPatternOrderIndex;
		playbackStore.isPlaying;
		baseTime = currentTime;
		baseTimestamp = Date.now();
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
