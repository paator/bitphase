<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import type { Instrument } from '../../models/song';
	import { Instrument as InstrumentModel } from '../../models/song';
	import IconCarbonWaveform from '~icons/carbon/waveform';
	import IconCarbonHexagonSolid from '~icons/carbon/hexagon-solid';
	import IconCarbonHexagonOutline from '~icons/carbon/hexagon-outline';
	import IconCarbonCopy from '~icons/carbon/copy';
	import IconCarbonTrashCan from '~icons/carbon/trash-can';
	import IconCarbonAdd from '~icons/carbon/add';
	import IconCarbonMaximize from '~icons/carbon/maximize';
	import IconCarbonMinimize from '~icons/carbon/minimize';
	import IconCarbonSave from '~icons/carbon/save';
	import IconCarbonDocumentImport from '~icons/carbon/document-import';
	import IconCarbonFolder from '~icons/carbon/folder';
	import Card from '../Card/Card.svelte';
	import { ToolbarButton } from '../ToolbarButton';
	import { ItemGridCell } from '../ItemGridCell';
	import { ListResizeDivider } from '../ListResizeDivider';
	import PresetsModal from '../Modal/PresetsModal.svelte';
	import { open } from '../../services/modal/modal-service';
	import { downloadJson, pickFileAsText } from '../../utils/file-download';
	import EditableIdField from '../EditableIdField/EditableIdField.svelte';
	import { getContext, tick, untrack } from 'svelte';
	import type { AudioService } from '../../services/audio/audio-service';
	import type { ChipProcessor } from '../../chips/base/processor';
	import { getChipByType } from '../../chips/registry';
	import { DEFAULT_CHIP_TYPE } from '../../chips/chip-registration';
	import { cloneInstrument, isInstrumentUsed } from '../../services/instrument/instrument-copy';
	import PillTabs, { type PillTab } from '../PillTabs/PillTabs.svelte';
	import {
		isValidInstrumentId,
		normalizeInstrumentId,
		getNextAvailableInstrumentId,
		isInstrumentIdInRange,
		MAX_INSTRUMENT_ID_NUM,
		instrumentIdLabel,
		instrumentIdToNumber
	} from '../../utils/instrument-id';
	import { migrateInstrumentIdInSong } from '../../services/project/id-migration';
	import {
		filterInstrumentsForChip,
		getOrderedProjectChipTypes,
		resolveInstrumentChipType,
		shouldSyncSelectedChipToActiveEditor
	} from '../../services/instrument/instrument-filter';
	import {
		applyInstrumentPreset,
		parseInstrumentPreset,
		serializeInstrumentPreset,
		type InstrumentPresetPayload
	} from '../../services/instrument/instrument-preset';
	import { editorStateStore } from '../../stores/editor-state.svelte';
	import SongBankTabs from '../Song/SongBankTabs.svelte';
	import { defaultInstrumentName } from '../../chips/ay/pt3-names';
	import { PT3_INSTRUMENT_SLOTS } from '../../chips/ay/pt3-banks';
	import { projectStore } from '../../stores/project.svelte';
	import { settingsStore } from '../../stores/settings.svelte';
	import { computeGridRows } from '../../utils/compute-grid-rows';
	import { createPersistedResizableListHeight } from '../../utils/persisted-resizable-list-height.svelte';
	import {
		ITEM_ROW_HEIGHT,
		ITEM_BUTTON_BAR_HEIGHT,
		DEFAULT_ITEM_LIST_HEIGHT,
		MIN_ITEM_LIST_HEIGHT,
		MAX_ITEM_LIST_HEIGHT
	} from '../../config/item-grid';

	const services: { audioService: AudioService } = getContext('container');
	const requestPatternRedraw = getContext<() => void>('requestPatternRedraw');

	let {
		isExpanded = $bindable(false),
		canExpand = true,
		extraActions = [],
		chipProcessors,
		syncChipType,
		activeEditorIndex = 0,
		onSelectSong,
		selectedChipType = $bindable('')
	}: {
		isExpanded: boolean;
		canExpand?: boolean;
		extraActions?: ComponentProps<typeof Card>['actions'];
		chipProcessors: ChipProcessor[];
		syncChipType?: string;
		activeEditorIndex?: number;
		onSelectSong?: (songIndex: number) => void;
		selectedChipType?: string;
	} = $props();

	let allInstruments = $derived(projectStore.bankInstruments);
	const chipTypeTabs = $derived.by((): PillTab[] => {
		return getOrderedProjectChipTypes(chipProcessors).flatMap((chipType) => {
			const chip = getChipByType(chipType);
			return chip ? [{ id: chipType, label: chip.name }] : [];
		});
	});
	let lastSyncedEditorIndex = $state(-1);
	let lastSyncedChipType = $state<string | undefined>();
	const chip = $derived.by(() => {
		const chipType =
			selectedChipType || chipTypeTabs[0]?.id || syncChipType || DEFAULT_CHIP_TYPE;
		return getChipByType(chipType);
	});
	const chipInstruments = $derived(
		chip ? filterInstrumentsForChip(allInstruments, chip.type) : []
	);
	const songs = $derived(projectStore.songs);
	const hasSongs = $derived(songs.length > 0);
	const maxInstruments = $derived(
		projectStore.pt3Mode ? PT3_INSTRUMENT_SLOTS : MAX_INSTRUMENT_ID_NUM
	);

	const instrumentListResize = createPersistedResizableListHeight({
		storageKey: 'instrumentListHeight',
		min: MIN_ITEM_LIST_HEIGHT,
		max: MAX_ITEM_LIST_HEIGHT,
		defaultHeight: DEFAULT_ITEM_LIST_HEIGHT
	});

	const instrumentGridRows = $derived.by(() =>
		computeGridRows(
			chipInstruments,
			instrumentListResize.listHeight,
			ITEM_ROW_HEIGHT,
			ITEM_BUTTON_BAR_HEIGHT
		)
	);

	function initialInstrumentIndex(): number {
		const chipType =
			selectedChipType ||
			getOrderedProjectChipTypes(chipProcessors)[0] ||
			syncChipType ||
			DEFAULT_CHIP_TYPE;
		const instruments = filterInstrumentsForChip(projectStore.bankInstruments, chipType);
		const targetId = editorStateStore.getCurrentInstrument(chipType);
		if (!targetId) return 0;
		const index = instruments.findIndex((instrument) => instrument.id === targetId);
		return index >= 0 ? index : 0;
	}

	let selectedInstrumentIndex = $state(initialInstrumentIndex());
	let instrumentListScrollRef: HTMLDivElement | null = $state(null);

	$effect(() => {
		if (chipTypeTabs.length === 0) return;
		if (!selectedChipType || !chipTypeTabs.some((tab) => tab.id === selectedChipType)) {
			selectedChipType = syncChipType ?? chipTypeTabs[0].id;
		}
	});

	$effect(() => {
		const editorIndex = activeEditorIndex;
		const chipAtCursorChanged = !!lastSyncedChipType && lastSyncedChipType !== syncChipType;
		const shouldSync =
			chipAtCursorChanged ||
			shouldSyncSelectedChipToActiveEditor(lastSyncedEditorIndex, editorIndex);
		lastSyncedEditorIndex = editorIndex;
		lastSyncedChipType = syncChipType;
		if (shouldSync && syncChipType) {
			selectedChipType = syncChipType;
		}
	});

	$effect(() => {
		const request = editorStateStore.selectInstrumentRequest;
		if (!request) return;
		if (request.chipType) {
			selectedChipType = request.chipType;
			return;
		}
		const instrument = allInstruments.find((inst) => inst.id === request.instrumentId);
		if (instrument) {
			selectedChipType = resolveInstrumentChipType(instrument);
		}
	});

	$effect(() => {
		chip?.type;
		if (editorStateStore.selectInstrumentRequest) return;
		if (chipInstruments.length > 0 && chipInstruments[selectedInstrumentIndex]) {
			const instrumentId = chipInstruments[selectedInstrumentIndex].id;
			untrack(() => {
				editorStateStore.setCurrentInstrumentForChip(
					chipInstruments[selectedInstrumentIndex].chipType,
					instrumentId
				);
			});
		}
	});

	$effect(() => {
		const targetId = chip ? editorStateStore.getCurrentInstrument(chip.type) : null;
		const idx = chipInstruments.findIndex((inst) => inst.id === targetId);
		if (idx >= 0 && idx !== selectedInstrumentIndex) {
			selectedInstrumentIndex = idx;
		} else if (idx < 0 && chipInstruments.length > 0) {
			selectedInstrumentIndex = 0;
			untrack(() => {
				editorStateStore.setCurrentInstrumentForChip(
					chipInstruments[0].chipType,
					chipInstruments[0].id
				);
			});
		}
		if (editorStateStore.selectInstrumentRequest) {
			editorStateStore.clearSelectInstrumentRequest();
		}
	});

	$effect(() => {
		const index = selectedInstrumentIndex;
		if (!instrumentListScrollRef || index < 0) return;
		tick().then(() => {
			const el = instrumentListScrollRef?.querySelector(
				`[data-instrument-index="${index}"]`
			) as HTMLElement | null;
			el?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
		});
	});

	const instrumentEditorRequest = $derived.by(() => {
		const loader = chip?.loadInstrumentEditor;
		if (!chip || !loader) return null;
		return { type: chip.type, promise: loader() };
	});
	const asHex = $derived(settingsStore.hexNumerals);

	const hexIcon = $derived(asHex ? IconCarbonHexagonSolid : IconCarbonHexagonOutline);
	const expandIcon = $derived(isExpanded ? IconCarbonMinimize : IconCarbonMaximize);

	const cardActions = $derived([
		...extraActions,
		{
			label: 'Hex',
			icon: hexIcon,
			onClick: () => settingsStore.set('hexNumerals', !asHex),
			class: asHex ? 'text-[var(--color-app-primary)]' : ''
		},
		...(canExpand
			? [
					{
						label: isExpanded ? 'Collapse panel' : 'Expand panel',
						icon: expandIcon,
						onClick: () => (isExpanded = !isExpanded),
						class: ''
					}
				]
			: [])
	]);

	function compareInstrumentIds(a: Instrument, b: Instrument): number {
		return parseInt(a.id, 36) - parseInt(b.id, 36);
	}

	function sortInstrumentsAndSyncSelection(selectedId?: string): void {
		const sorted = [...allInstruments].sort(compareInstrumentIds);
		const needsSort = sorted.some((inst, i) => inst !== allInstruments[i]);
		if (needsSort) {
			projectStore.bankInstruments = sorted;
		}
		if (selectedId !== undefined && chip) {
			const filtered = filterInstrumentsForChip(projectStore.bankInstruments, chip.type);
			const newIndex = filtered.findIndex((inst) => inst.id === selectedId);
			if (newIndex >= 0) selectedInstrumentIndex = newIndex;
		}
	}

	function recordInstrumentUpdate(before: Instrument[], label: string): void {
		projectStore.recordCoalescedHistory(
			'instrument.update',
			{
				type: 'instrument.update',
				label,
				affectedDomains: ['instruments']
			},
			[projectStore.createSetDiff(['instruments'], before, projectStore.instruments)]
		);
	}

	function handleInstrumentChange(instrument: Instrument): void {
		if (!hasSongs) return;
		const id = instrument.id;
		const idx = allInstruments.findIndex((inst) => inst.id === id);
		if (idx >= 0) {
			const beforeInstruments = projectStore.cloneForHistory(projectStore.instruments);
			const updated = [...allInstruments];
			updated[idx] = { ...instrument };
			projectStore.bankInstruments = updated;
			recordInstrumentUpdate(beforeInstruments, `Edit instrument ${id}`);
		}
		services.audioService.updateInstruments(projectStore.instruments);
	}

	async function addInstrument(): Promise<void> {
		if (!hasSongs) return;
		const existingIds = allInstruments.map((inst) => inst.id);
		const newId = getNextAvailableInstrumentId(existingIds);
		if (!newId) return;
		if (!chip) return;
		const newInstrument = new InstrumentModel(
			newId,
			defaultInstrumentName(newId, projectStore.pt3Mode),
			chip.type
		);
		const beforeInstruments = projectStore.cloneForHistory(projectStore.instruments);
		projectStore.bankInstruments = [...allInstruments, newInstrument];
		const entry = projectStore.recordHistory(
			{
				type: 'instrument.add',
				label: `Add instrument ${newId}`,
				affectedDomains: ['instruments']
			},
			[
				projectStore.createSetDiff(
					['instruments'],
					beforeInstruments,
					projectStore.instruments
				)
			]
		);
		if (projectStore.pt3Mode && !entry) return;
		sortInstrumentsAndSyncSelection(newId);
		editorStateStore.setCurrentInstrumentForChip(chip.type, newId);
		services.audioService.updateInstruments(projectStore.instruments);
		await tick();
		instrumentListScrollRef
			?.querySelector(`[data-instrument-index="${selectedInstrumentIndex}"]`)
			?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
	}

	function removeInstrument(index: number): void {
		if (!hasSongs) return;
		const toRemove = chipInstruments[index];
		if (!toRemove || chipInstruments.length <= 1) return;
		const beforeInstruments = projectStore.cloneForHistory(projectStore.instruments);
		projectStore.bankInstruments = allInstruments.filter((inst) => inst.id !== toRemove.id);
		if (selectedInstrumentIndex >= chipInstruments.length - 1) {
			selectedInstrumentIndex = Math.max(0, chipInstruments.length - 2);
		}
		projectStore.recordHistory(
			{
				type: 'instrument.remove',
				label: `Remove instrument ${toRemove.id}`,
				affectedDomains: ['instruments']
			},
			[
				projectStore.createSetDiff(
					['instruments'],
					beforeInstruments,
					projectStore.instruments
				)
			]
		);
		services.audioService.updateInstruments(projectStore.instruments);
	}

	async function copyInstrument(copiedIndex: number): Promise<void> {
		if (!hasSongs) return;
		const instrument = chipInstruments[copiedIndex];
		if (!instrument || !chip) return;
		const existingIds = allInstruments.map((inst) => inst.id);
		const newId = getNextAvailableInstrumentId(existingIds);
		if (!newId) return;
		const copy = cloneInstrument(instrument, { id: newId, name: instrument.name + ' (Copy)' });

		const beforeInstruments = projectStore.cloneForHistory(projectStore.instruments);
		projectStore.bankInstruments = [...allInstruments, copy];
		const entry = projectStore.recordHistory(
			{
				type: 'instrument.copy',
				label: `Copy instrument ${instrument.id}`,
				affectedDomains: ['instruments']
			},
			[
				projectStore.createSetDiff(
					['instruments'],
					beforeInstruments,
					projectStore.instruments
				)
			]
		);
		if (projectStore.pt3Mode && !entry) return;
		sortInstrumentsAndSyncSelection(newId);
		editorStateStore.setCurrentInstrumentForChip(chip.type, newId);
		services.audioService.updateInstruments(projectStore.instruments);
		await tick();
		instrumentListScrollRef
			?.querySelector(`[data-instrument-index="${selectedInstrumentIndex}"]`)
			?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
	}

	function updateInstrumentId(index: number, newId: string): void {
		const normalizedId = normalizeInstrumentId(newId);
		if (
			!isValidInstrumentId(normalizedId) ||
			!isInstrumentIdInRange(normalizedId) ||
			instrumentIdToNumber(normalizedId) > maxInstruments
		) {
			return;
		}
		const oldId = chipInstruments[index].id;
		const existingIds = allInstruments.map((inst) => inst.id).filter((id) => id !== oldId);
		if (existingIds.includes(normalizedId)) {
			return;
		}
		const beforeInstruments = projectStore.cloneForHistory(projectStore.instruments);
		const beforeSongs = projectStore.cloneForHistory(projectStore.songs);
		const beforePatterns = projectStore.cloneForHistory(projectStore.patterns);
		for (const song of projectStore.bankSongs) {
			migrateInstrumentIdInSong(song, oldId, normalizedId);
		}
		const globalIndex = allInstruments.findIndex((inst) => inst.id === oldId);
		if (globalIndex < 0) return;
		const updated = [...allInstruments];
		updated[globalIndex] = { ...updated[globalIndex], id: normalizedId };
		projectStore.bankInstruments = updated;
		sortInstrumentsAndSyncSelection(normalizedId);
		projectStore.recordHistory(
			{
				type: 'instrument.changeId',
				label: `Rename instrument ${oldId} to ${normalizedId}`,
				affectedDomains: ['instruments', 'patterns']
			},
			[
				projectStore.createSetDiff(
					['instruments'],
					beforeInstruments,
					projectStore.instruments
				),
				projectStore.createSetDiff(['songs'], beforeSongs, projectStore.songs),
				...projectStore.diffPatterns(beforePatterns)
			]
		);
		services.audioService.updateInstruments(projectStore.instruments);
		requestPatternRedraw?.();
	}

	let editingInstrumentId: number | null = $state(null);
	let editingInstrumentIdValue = $state('');

	function startEditingInstrumentId(index: number): void {
		editingInstrumentId = index;
		editingInstrumentIdValue = instrumentIdLabel(
			chipInstruments[index]?.id || '',
			projectStore.pt3Mode
		);
	}

	function finishEditingInstrumentId(): void {
		if (editingInstrumentId !== null) {
			updateInstrumentId(editingInstrumentId, editingInstrumentIdValue);
			editingInstrumentId = null;
			editingInstrumentIdValue = '';
		}
	}

	function cancelEditingInstrumentId(): void {
		editingInstrumentId = null;
		editingInstrumentIdValue = '';
	}

	function saveInstrument(): void {
		if (chipInstruments.length === 0) return;
		const inst = chipInstruments[selectedInstrumentIndex];
		if (!inst) return;
		downloadJson(`instrument-${inst.id}.json`, serializeInstrumentPreset(inst));
	}

	function replaceInstrumentFromPreset(
		id: string,
		payload: InstrumentPresetPayload,
		label: string
	): void {
		if (!chip) return;
		const updated = applyInstrumentPreset(allInstruments, payload, id, chip.type);
		if (updated) {
			const beforeInstruments = projectStore.cloneForHistory(projectStore.instruments);
			projectStore.bankInstruments = updated;
			projectStore.recordHistory(
				{
					type: 'instrument.replace',
					label,
					affectedDomains: ['instruments']
				},
				[
					projectStore.createSetDiff(
						['instruments'],
						beforeInstruments,
						projectStore.instruments
					)
				]
			);
		}
		services.audioService.updateInstruments(projectStore.instruments);
		requestPatternRedraw?.();
	}

	async function loadInstrument(): Promise<void> {
		if (!chip || chipInstruments.length === 0) return;
		try {
			const text = await pickFileAsText();
			const payload = parseInstrumentPreset(JSON.parse(text));
			if (!payload) {
				throw new Error('Invalid format: expected an instrument object');
			}
			const currentId = chipInstruments[selectedInstrumentIndex]?.id ?? '01';
			replaceInstrumentFromPreset(currentId, payload, `Replace instrument ${currentId}`);
		} catch (err) {
			if ((err as Error).message !== 'No file selected') {
				alert('Failed to load instrument: ' + (err as Error).message);
			}
		}
	}

	async function openPresets(): Promise<void> {
		if (!chip || chipInstruments.length === 0) return;
		const payload = parseInstrumentPreset(
			await open(PresetsModal, { presetType: 'instrument' })
		);
		if (!payload) {
			return;
		}
		const currentId = chipInstruments[selectedInstrumentIndex]?.id ?? '01';
		replaceInstrumentFromPreset(currentId, payload, `Apply preset to instrument ${currentId}`);
	}

	function getInstrumentIdError(index: number, id: string): string | null {
		const normalizedId = normalizeInstrumentId(id);
		if (!isValidInstrumentId(normalizedId)) {
			return 'Invalid format (must be 2 characters: 0-9, A-Z)';
		}
		if (
			!isInstrumentIdInRange(normalizedId) ||
			instrumentIdToNumber(normalizedId) > maxInstruments
		) {
			return projectStore.pt3Mode
				? 'ID must be between 1 and V'
				: 'ID must be between 01 and ZZ';
		}
		const editingInstrument = chipInstruments[index];
		const existingIds = allInstruments
			.map((inst) => inst.id)
			.filter((instId) => instId !== editingInstrument?.id);
		if (existingIds.includes(normalizedId)) {
			return 'This ID is already used';
		}
		return null;
	}

	$effect(() => {
		const currentInstruments = chipInstruments;
		if (currentInstruments && selectedInstrumentIndex >= currentInstruments.length) {
			selectedInstrumentIndex = 0;
		}
	});

	$effect(() => {
		if (!chipInstruments || chipInstruments.length === 0) return;
		sortInstrumentsAndSyncSelection(chipInstruments[selectedInstrumentIndex]?.id);
	});
</script>

<div class="flex h-full flex-col">
	<Card
		title="Instruments"
		icon={IconCarbonWaveform}
		fullHeight={true}
		class="flex flex-col phone:overflow-y-auto"
		actions={cardActions}>
		{#snippet children()}
			<SongBankTabs activeSongIndex={activeEditorIndex} onSelect={onSelectSong} />
			{#if chipTypeTabs.length > 1}
				<div
					class="shrink-0 border-b border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] px-3 py-2">
					<PillTabs bind:activeTabId={selectedChipType} tabs={chipTypeTabs} size="sm" />
				</div>
			{/if}
			<div
				class="flex shrink-0 flex-col border-b border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)]"
				style="height: {instrumentListResize.listHeight}px">
				<div
					class="flex min-h-0 flex-1 flex-col overflow-x-auto overflow-y-hidden"
					bind:this={instrumentListScrollRef}>
					{#each instrumentGridRows as cells, rowIndex (rowIndex)}
						<div
							class="flex min-w-max shrink-0 items-stretch border-b border-[var(--color-app-border)]"
							style="height: {ITEM_ROW_HEIGHT}px">
							{#each cells as { item: instrument, index } (index)}
								{@const isSelected = selectedInstrumentIndex === index}
								<ItemGridCell
									dataIndexKind="instrument"
									dataValue={index}
									{isSelected}
									isUsed={isInstrumentUsed(instrument)}
									isEditing={editingInstrumentId === index}
									accentColor={instrument.color}
									idLabel={instrumentIdLabel(
										instrument.id,
										projectStore.pt3Mode
									)}
									nameLabel={instrument.name}
									copyTitle="Copy instrument"
									removeTitle="Remove instrument"
									showCopy={hasSongs}
									showRemove={hasSongs && chipInstruments.length > 1}
									onSelect={() => (selectedInstrumentIndex = index)}
									onDoubleClick={() => {
										if (hasSongs) startEditingInstrumentId(index);
									}}
									onCopy={(e) => {
										e.stopPropagation();
										copyInstrument(index);
									}}
									onRemove={(e) => {
										e.stopPropagation();
										removeInstrument(index);
									}}>
									{#snippet edit()}
										<EditableIdField
											bind:value={editingInstrumentIdValue}
											error={editingInstrumentIdValue
												? getInstrumentIdError(
														index,
														editingInstrumentIdValue
													)
												: null}
											onCommit={finishEditingInstrumentId}
											onCancel={cancelEditingInstrumentId}
											maxLength={projectStore.pt3Mode ? 1 : 2}
											inputFilter={(v) =>
												v
													.toUpperCase()
													.slice(0, projectStore.pt3Mode ? 1 : 2)
													.replace(/[^0-9A-Z]/g, '')} />
									{/snippet}
								</ItemGridCell>
							{/each}
						</div>
					{/each}
				</div>
				<div
					class="flex shrink-0 items-center gap-2 overflow-x-auto border-t border-[var(--color-app-border)] px-2 py-1.5 pointer-coarse:py-0 phone:gap-1 phone:px-1">
					<ToolbarButton
						icon={IconCarbonAdd}
						label="Add"
						onclick={addInstrument}
						disabled={!hasSongs || allInstruments.length >= maxInstruments}
						title={!hasSongs
							? 'Add a chip before creating instruments'
							: allInstruments.length >= maxInstruments
								? projectStore.pt3Mode
									? 'Maximum 31 instruments per AY (1–V)'
									: 'Maximum 1295 instruments (01–ZZ)'
								: 'Add new instrument'} />
					<ToolbarButton
						class="hidden pointer-coarse:flex"
						icon={IconCarbonCopy}
						label="Copy"
						onclick={() => void copyInstrument(selectedInstrumentIndex)}
						disabled={!hasSongs || allInstruments.length >= maxInstruments} />
					<ToolbarButton
						class="hidden pointer-coarse:flex"
						icon={IconCarbonTrashCan}
						label="Delete"
						onclick={() => removeInstrument(selectedInstrumentIndex)}
						disabled={!hasSongs || chipInstruments.length <= 1} />
					<ToolbarButton
						icon={IconCarbonSave}
						label="Save"
						onclick={saveInstrument}
						disabled={!hasSongs || chipInstruments.length === 0}
						title="Save selected instrument to JSON file" />
					<ToolbarButton
						icon={IconCarbonDocumentImport}
						label="Load"
						onclick={loadInstrument}
						disabled={!hasSongs || chipInstruments.length === 0}
						title="Load instrument from JSON file into selected slot" />
					<ToolbarButton
						icon={IconCarbonFolder}
						label="Presets"
						onclick={openPresets}
						disabled={!hasSongs || chipInstruments.length === 0}
						title="Load instrument from built-in presets" />
				</div>
			</div>

			<ListResizeDivider
				isResizing={instrumentListResize.isResizing}
				label="Drag to resize instrument list"
				onpointerdown={instrumentListResize.beginResize} />

			<div
				id="instrument-detail-panel"
				class="relative min-h-0 flex-1 overflow-hidden phone:flex-none phone:overflow-visible"
				class:pointer-events-none={!hasSongs}
				class:opacity-50={!hasSongs}>
				<div class="h-full overflow-auto p-4 phone:h-auto phone:p-2 has-[.phone-rows]:overflow-visible">
					{#if chipInstruments[selectedInstrumentIndex] && instrumentEditorRequest}
						{#key `${instrumentEditorRequest.type}:${chipInstruments[selectedInstrumentIndex].songIndex ?? ''}:${chipInstruments[selectedInstrumentIndex].id}`}
							{#await instrumentEditorRequest.promise}
								<p class="text-sm text-[var(--color-app-text-muted)]">
									Loading instrument editor…
								</p>
							{:then module}
								{@const InstrumentEditor = module.default}
								<InstrumentEditor
									instrument={chipInstruments[selectedInstrumentIndex]}
									{asHex}
									{isExpanded}
									onInstrumentChange={handleInstrumentChange} />
							{/await}
						{/key}
					{:else if chipInstruments[selectedInstrumentIndex] && chip}
						<p class="text-sm text-[var(--color-app-text-muted)]">
							Instrument editor for {chip.name} is not available yet.
						</p>
					{/if}
				</div>
			</div>
		{/snippet}
	</Card>
</div>
