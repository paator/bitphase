<script lang="ts">
	import SettingSwitch from './SettingSwitch.svelte';
	import type { ChipProcessor } from '../../chips/base/processor';
	import type { ChipSetting } from '../../chips/base/schema';
	import {
		buildChipSettingsContext,
		collectSettingSideEffects,
		resolveChipSettingDisplayValue,
		settingConditionMet
	} from '../../chips/base/chip-settings';
	import { PT3_MODE_SETTING } from '../../chips/ay/song-settings';
	import type { Song } from '../../models/song';
	import { PROJECT_FIELDS } from '../../models/project-fields';
	import { normalizeInitialSpeed } from '../../models/project';
	import { getChipByType } from '../../chips/registry';
	import Card from '../Card/Card.svelte';
	import CardElement from '../Card/CardElement.svelte';
	import AdvancedModuleSettingsModal from '../Modal/AdvancedModuleSettingsModal.svelte';
	import ConfirmModal from '../Modal/ConfirmModal.svelte';
	import NotesModal from '../Modal/NotesModal.svelte';
	import Pt3ActivationModal from '../Modal/Pt3ActivationModal.svelte';
	import Pt3ModeModal from '../Modal/Pt3ModeModal.svelte';
	import { open } from '../../services/modal/modal-service';
	import DynamicField from './DynamicField.svelte';
	import IconCarbonChip from '~icons/carbon/chip';
	import IconCarbonFolders from '~icons/carbon/folders';
	import IconCarbonNotebook from '~icons/carbon/notebook';
	import IconCarbonSettingsAdjust from '~icons/carbon/settings-adjust';
	import { getContext } from 'svelte';
	import type { AudioService } from '../../services/audio/audio-service';
	import { projectStore } from '../../stores/project.svelte';
	import {
		planChannelLayoutChange,
		settingChangesChannels
	} from '../../services/project/channel-layout';
	import { ProjectService } from '../../services/project/project-service';
	import { findZeroDelaySlides } from '../../services/pattern/zero-delay-slides';

	let {
		chipProcessors,
		onChipSettingsApplied
	}: {
		chipProcessors: ChipProcessor[];
		onChipSettingsApplied?: () => void;
	} = $props();

	const songs = $derived(projectStore.songs);
	let rejectedChipSetting = $state(0);

	const services: { audioService: AudioService } = getContext('container');

	const songsByChipType = $derived.by(() => {
		const grouped = new Map<string, Song[]>();
		for (const song of songs) {
			if (!song.chipType) continue;
			if (!grouped.has(song.chipType)) {
				grouped.set(song.chipType, []);
			}
			grouped.get(song.chipType)!.push(song);
		}
		return Array.from(grouped.entries())
			.map(([chipType, songList]) => {
				const chip = getChipByType(chipType);
				return {
					chipType,
					songs: songList,
					chip,
					count: songList.length
				};
			})
			.filter((group) => group.chip !== null);
	});

	const chipsByType = $derived.by(() => {
		const grouped = new Map<string, ChipProcessor[]>();
		for (const processor of chipProcessors) {
			const type = processor.chip.type;
			if (!grouped.has(type)) {
				grouped.set(type, []);
			}
			grouped.get(type)!.push(processor);
		}
		return Array.from(grouped.entries()).map(([type, processors]) => ({
			type,
			processors,
			chip: processors[0].chip,
			count: processors.length
		}));
	});

	const findProjectField = (key: string) => PROJECT_FIELDS.find((field) => field.key === key)!;
	const initialSpeedSetting = findProjectField('initialSpeed');
	const SONG_INFO_KEYS = ['title', 'author'] as const;
	const perSongKeys: readonly string[] = [...SONG_INFO_KEYS, initialSpeedSetting.key];
	const projectSettings = $derived([
		...PROJECT_FIELDS.filter(
			(setting) =>
				!(projectStore.pt3Mode && setting.key === 'tempo') &&
				!(projectStore.independentOrders && perSongKeys.includes(setting.key))
		),
		...chipsByType.flatMap(
			(group) => group.chip.schema.settings?.filter((s) => s.group === 'project') || []
		)
	]);

	const projectContextKeys = $derived([
		...new Set(projectSettings.flatMap((s) => s.dependsOn ?? []))
	] as string[]);

	let chipSettingOverrides = $state<Record<string, Record<string, unknown>>>({});
	let previousSongsRef = $state<Song[] | undefined>(undefined);
	let settingsHistorySnapshot = $state<Record<string, unknown>>({});
	$effect(() => {
		if (songs !== previousSongsRef) {
			previousSongsRef = songs;
			chipSettingOverrides = {};
			settingsHistorySnapshot = { ...projectStore.settings };
		}
	});

	let projectContextState = $state<Record<string, unknown>>({});
	$effect(() => {
		for (const key of projectContextKeys) {
			const v = songs[0];
			projectContextState[key] = v
				? Number((v as unknown as Record<string, unknown>)[key] ?? 50)
				: 50;
		}
	});
	const projectContext = $derived(projectContextState);

	function getDependsOnKey(setting: ChipSetting, context: Record<string, unknown>): string {
		if (!setting.dependsOn?.length) return setting.key;
		return setting.dependsOn.map((k) => String(context[k] ?? '')).join('-');
	}

	function normalizeProjectNumber(value: unknown, setting: ChipSetting): number {
		const n = Number(value);
		if (!Number.isFinite(n) || (n === 0 && (setting.min ?? 0) > 0)) {
			return Number(setting.defaultValue) || 0;
		}
		return n;
	}

	function handleSettingChange(key: string, value: unknown, setting: ChipSetting) {
		const beforeSettings = {
			...projectStore.settings,
			[key]: settingsHistorySnapshot[key]
		};
		const normalized = setting.type === 'number' ? normalizeProjectNumber(value, setting) : value;
		const writesSong = key !== 'initialSpeed' && key !== 'tempo';
		const beforeSongs = writesSong ? projectStore.cloneForHistory(projectStore.songs) : null;
		if (writesSong) {
			for (const song of songs) {
				(song as unknown as Record<string, unknown>)[key] = normalized;
			}
			projectStore.touchSongs();
		}
		projectStore.settings[key] = normalized;
		settingsHistorySnapshot = { ...projectStore.settings };
		const diffs = [
			projectStore.createSetDiff(['settings'], beforeSettings, projectStore.settings)
		];
		if (writesSong && beforeSongs) {
			diffs.push(projectStore.createSetDiff(['songs'], beforeSongs, projectStore.songs));
		}
		projectStore.recordHistory(
			{
				type: 'settings.update',
				label: `Update ${setting.label}`,
				affectedDomains: writesSong ? ['settings', 'songs'] : ['settings']
			},
			diffs
		);
		if (setting.notifyAudioService) {
			for (const group of chipsByType) {
				services.audioService.chipSettings.forChip(group.type).set(key, normalized);
			}
		}
	}

	function setProjectField(key: string, value: unknown): void {
		if (key === 'title' || key === 'author') {
			projectStore.setSongInfo(0, key, String(value ?? ''));
		} else {
			projectStore.settings[key] = value;
		}
	}

	function handleLaneSpeedChange(index: number, value: unknown): void {
		const before = projectStore.orderForSong(index).initialSpeed;
		const after = normalizeInitialSpeed(value);
		projectStore.setSongOrderField(index, 'initialSpeed', after);
		projectStore.recordHistory(
			{
				type: 'settings.update',
				label: `Update AY ${index + 1} initial speed`,
				affectedDomains: ['songs']
			},
			[
				projectStore.createSetDiff(
					['songs', index, 'sequence', 'initialSpeed'],
					before,
					after
				)
			]
		);
	}

	function resolveAndPushTuningTable(chipType: string) {
		const chip = getChipByType(chipType);
		if (!chip?.schema.resolveTuningTable) return;
		const songsOfType = songs.filter((s) => s.chipType === chipType);
		if (songsOfType.length === 0) return;
		const song = songsOfType[0];
		const record = song as unknown as Record<string, unknown>;
		const table = chip.schema.resolveTuningTable(record);
		for (const s of songsOfType) {
			s.tuningTable = table;
		}
		services.audioService.chipSettings.forChip(chipType).set('tuningTable', [...table]);
	}

	function getChipSettingValue(chipType: string, key: string): unknown {
		const songsOfType = songs.filter((s) => s.chipType === chipType);
		if (songsOfType.length === 0) return undefined;
		return (songsOfType[0] as unknown as Record<string, unknown>)[key];
	}

	function sanitizeChipSettingValue(setting: ChipSetting, value: unknown): unknown {
		if (setting.type === 'select') {
			if (
				value === null ||
				value === undefined ||
				value === '' ||
				(typeof value === 'number' && !Number.isFinite(value))
			) {
				return setting.defaultValue;
			}
			if (typeof value === 'number') {
				if (setting.min !== undefined && value < setting.min) return setting.defaultValue;
				if (setting.max !== undefined && value > setting.max) return setting.defaultValue;
			}
			return value;
		}
		if (setting.type === 'number') {
			const n = Number(value);
			if (!Number.isFinite(n)) return setting.defaultValue ?? setting.min ?? 0;
			if (setting.min !== undefined && setting.max !== undefined) {
				return Math.min(setting.max, Math.max(setting.min, n));
			}
			if (setting.min !== undefined) return Math.max(setting.min, n);
			if (setting.max !== undefined) return Math.min(setting.max, n);
			return n;
		}
		return value;
	}

	function buildChipContext(
		chipType: string,
		chipSettings: ChipSetting[]
	): Record<string, unknown> {
		const values: Record<string, unknown> = {};
		for (const setting of chipSettings) {
			values[setting.key] = sanitizeChipSettingValue(
				setting,
				chipSettingOverrides[chipType]?.[setting.key] ??
					getChipSettingValue(chipType, setting.key) ??
					setting.defaultValue
			);
		}
		return buildChipSettingsContext(chipSettings, values);
	}

	function getChipSettingDisplayValue(
		chipType: string,
		setting: ChipSetting,
		context: Record<string, unknown>
	): unknown {
		const baseValue = sanitizeChipSettingValue(
			setting,
			chipSettingOverrides[chipType]?.[setting.key] ??
				getChipSettingValue(chipType, setting.key) ??
				setting.defaultValue
		);
		return resolveChipSettingDisplayValue(setting, baseValue, context);
	}

	function applyChipSettingValues(
		chipType: string,
		updates: Record<string, unknown>,
		chipSettings: ChipSetting[]
	) {
		const songsOfType = songs.filter((s) => s.chipType === chipType);
		for (const [updateKey, updateValue] of Object.entries(updates)) {
			const currentValue = getChipSettingValue(chipType, updateKey);
			const audioValue = services.audioService.chipSettings.forChip(chipType).get(updateKey);
			const updateSetting = chipSettings.find((s) => s.key === updateKey);
			const needsSongUpdate = songsOfType.some(
				(song) => (song as unknown as Record<string, unknown>)[updateKey] !== updateValue
			);
			const needsAudioUpdate =
				updateSetting?.notifyAudioService &&
				(currentValue !== updateValue || audioValue !== updateValue);
			if (!needsSongUpdate && !needsAudioUpdate) continue;

			if (needsSongUpdate) {
				for (const song of songsOfType) {
					(song as unknown as Record<string, unknown>)[updateKey] = updateValue;
				}
				chipSettingOverrides[chipType] = {
					...(chipSettingOverrides[chipType] ?? {}),
					[updateKey]: updateValue
				};
			}
			if (needsAudioUpdate) {
				services.audioService.chipSettings.forChip(chipType).set(updateKey, updateValue);
			}
		}
	}

	async function openAdvancedModuleSettings(): Promise<void> {
		const style = await open(AdvancedModuleSettingsModal, {
			commandDelayStyle: projectStore.commandDelayStyle,
			pt3Mode: projectStore.pt3Mode,
			affectedSlideCount: projectStore.patterns.flatMap(findZeroDelaySlides).length
		}).catch(() => undefined);
		if (style) projectStore.setCommandDelayStyle(style);
	}

	async function openNotes(): Promise<void> {
		const notes = await open(NotesModal, { notes: projectStore.notes }).catch(() => undefined);
		if (notes !== undefined) projectStore.setNotes(notes);
	}

	const advancedSettingsAction = {
		label: 'Advanced module settings',
		shortLabel: 'Advanced',
		icon: IconCarbonSettingsAdjust,
		onClick: () => void openAdvancedModuleSettings()
	};
	const notesAction = {
		label: 'Notes',
		icon: IconCarbonNotebook,
		onClick: () => void openNotes()
	};
	const projectActions = $derived(
		songs.length > 0 ? [advancedSettingsAction, notesAction] : [notesAction]
	);

	async function changePt3Mode(enabled: boolean): Promise<void> {
		const issues = enabled ? projectStore.pt3ActivationIssues() : [];
		if (issues.length > 0) {
			rejectedChipSetting++;
			await open(Pt3ActivationModal, { issues }).catch(() => {});
			return;
		}
		const confirmed = await open(Pt3ModeModal, {
			enabled,
			songCount: songs.length
		}).catch(() => false);
		if (confirmed !== true || !projectStore.setPt3Mode(enabled)) rejectedChipSetting++;
	}

	async function changeEnvelopePitchDithering(enabled: boolean): Promise<void> {
		if (!enabled) {
			const confirmed = await open(ConfirmModal, {
				title: 'Turn off envelope pitch dithering?',
				message:
					'This rounds fractional envelope periods in every AY pattern to the nearest whole number (minimum 1). Turning dithering back on won’t restore the fractions. You can undo this change.',
				confirmLabel: 'Round periods and turn off'
			}).catch(() => false);
			if (confirmed !== true) {
				rejectedChipSetting++;
				return;
			}
			services.audioService.stop();
		}
		projectStore.setEnvelopePitchDithering(enabled);
		services.audioService.chipSettings.forChip('ay').set('envelopePitchDithering', enabled);
	}

	async function changeChannelLayout(
		chipType: string,
		key: string,
		value: unknown,
		label: string
	): Promise<void> {
		const schema = getChipByType(chipType)!.schema;
		const losses = songs
			.map((song, index) => ({ song, patterns: projectStore.patterns[index] ?? [] }))
			.filter(({ song }) => song.chipType === chipType)
			.map(({ song, patterns }) =>
				planChannelLayoutChange(song, patterns, schema, key, value)
			)
			.filter((change) => change.losesContent);
		if (losses.length > 0) {
			const names = losses[0]!.removedLabels.join(', ');
			const confirmed = await open(ConfirmModal, {
				message: `This removes the channels ${names} and everything in them. Undo brings them back.`
			}).catch(() => false);
			if (confirmed !== true) {
				rejectedChipSetting++;
				return;
			}
		}
		services.audioService.stop();
		projectStore.changeChannelLayout(chipType, key, value, label);
	}

	function handleChipSettingChange(
		chipType: string,
		key: string,
		value: unknown,
		setting: ChipSetting
	) {
		if (chipType === 'ay' && key === 'envelopePitchDithering') {
			void changeEnvelopePitchDithering(value === true);
			return;
		}
		if (key === PT3_MODE_SETTING) {
			void changePt3Mode(value === true);
			return;
		}
		const chipSchema = getChipByType(chipType)?.schema;
		const firstSong = songs.find((song) => song.chipType === chipType);
		if (chipSchema && firstSong && settingChangesChannels(chipSchema, firstSong, key, value)) {
			void changeChannelLayout(chipType, key, value, setting.label);
			return;
		}
		const beforeSongs = projectStore.cloneForHistory(projectStore.songs);
		const beforeSettings = { ...projectStore.settings };
		const normalized = sanitizeChipSettingValue(setting, value);
		const sharesInterruptFrequency =
			key === 'interruptFrequency' && typeof normalized === 'number';
		const songsOfType = sharesInterruptFrequency
			? songs
			: songs.filter((s) => s.chipType === chipType);
		if (sharesInterruptFrequency) {
			ProjectService.shareInterruptFrequency(songs, normalized);
			projectStore.settings.interruptFrequency = normalized;
			projectStore.touchSongs();
		} else {
			for (const song of songsOfType) {
				(song as unknown as Record<string, unknown>)[key] = normalized;
			}
			projectStore.touchSongs();
		}
		if (sharesInterruptFrequency) {
			const nextOverrides = { ...chipSettingOverrides };
			for (const group of songsByChipType) {
				nextOverrides[group.chipType] = {
					...(nextOverrides[group.chipType] ?? {}),
					interruptFrequency: normalized
				};
			}
			chipSettingOverrides = nextOverrides;
		} else {
			chipSettingOverrides[chipType] = {
				...(chipSettingOverrides[chipType] ?? {}),
				[key]: normalized
			};
		}
		if (projectContextKeys.includes(key)) {
			projectContextState[key] = Number(normalized);
		}

		const chip = getChipByType(chipType);
		const chipSettings = chip?.schema.settings?.filter((s) => s.group === 'chip') ?? [];
		if (chip?.schema.tuningTableSettingKeys?.includes(key)) {
			resolveAndPushTuningTable(chipType);
			onChipSettingsApplied?.();
		}

		if (setting.notifyAudioService) {
			const processorGroups = sharesInterruptFrequency
				? chipsByType
				: chipsByType.filter((group) => group.type === chipType);
			for (const group of processorGroups) {
				services.audioService.chipSettings.forChip(group.type).set(key, normalized);
			}

			if (chip) {
				const context = buildChipContext(chipType, chipSettings);
				const sideEffects = collectSettingSideEffects(chip.schema, key, normalized, context);
				if (sideEffects.length > 0) {
					applyChipSettingValues(
						chipType,
						Object.fromEntries(sideEffects.map((effect) => [effect.key, effect.value])),
						chipSettings
					);
					if (
						sideEffects.some((effect) =>
							chip.schema.tuningTableSettingKeys?.includes(effect.key)
						)
					) {
						resolveAndPushTuningTable(chipType);
						onChipSettingsApplied?.();
					}
				}
			}
		}
		const diffs = [projectStore.createSetDiff(['songs'], beforeSongs, projectStore.songs)];
		if (sharesInterruptFrequency) {
			diffs.push(
				projectStore.createSetDiff(['settings'], beforeSettings, projectStore.settings)
			);
		}
		projectStore.recordHistory(
			{
				type: 'chipSettings.update',
				label: `Update ${setting.label}`,
				affectedDomains: sharesInterruptFrequency
					? ['chipSettings', 'songs', 'settings']
					: ['chipSettings', 'songs']
			},
			diffs
		);
	}

	$effect(() => {
		songsByChipType.forEach((group) => {
			if (!group.chip?.schema.resolveTuningTable) return;
			resolveAndPushTuningTable(group.chipType);
		});
	});
</script>

<div class="flex h-full flex-col gap-3 overflow-auto p-4">
	<Card
		title="Project Info"
		icon={IconCarbonFolders}
		class="flex w-full flex-col gap-2 p-3"
		actions={projectActions}>
		{#if projectStore.independentOrders}
			<div
				class="grid grid-cols-[auto_minmax(0,3fr)_minmax(0,2fr)_3rem] items-center gap-x-2 gap-y-1.5 text-[10px] text-[var(--color-app-text-tertiary)]">
				<span></span>
				<span>Title:</span>
				<span>Author:</span>
				<span>Speed:</span>
				{#each songs as _, index}
					<span class="text-xs text-[var(--color-app-text-primary)]">AY {index + 1}</span>
					{#each SONG_INFO_KEYS as key (key)}
						<DynamicField
							setting={findProjectField(key)}
							maxlength={32}
							bind:value={
								() => projectStore.songInfo(index)[key],
								(value) => projectStore.setSongInfo(index, key, String(value ?? ''))
							} />
					{/each}
					<DynamicField
						setting={initialSpeedSetting}
						value={projectStore.orderForSong(index).initialSpeed}
						onChange={(_key, value) => handleLaneSpeedChange(index, value)} />
				{/each}
			</div>
		{/if}
		<div class="phone:items-end flex flex-wrap gap-2">
			{#each projectSettings as setting (setting.key)}
				{#if setting.startNewRow}
					<div class="h-0 min-h-0 w-full basis-full" aria-hidden="true"></div>
				{/if}
				<div
					class={setting.fullWidth
						? 'w-full basis-full'
						: setting.type === 'toggle'
							? ''
							: setting.type === 'number'
								? 'phone:min-w-fit min-w-0 flex-1 basis-0'
								: 'min-w-0 flex-1 basis-0'}>
					<CardElement label={setting.label}>
						{#key getDependsOnKey(setting, projectContext)}
							<DynamicField
								{setting}
								bind:value={
									() => projectStore.settings[setting.key],
									(value) => setProjectField(setting.key, value)
								}
								maxlength={projectStore.pt3Mode &&
								(setting.key === 'title' || setting.key === 'author')
									? 32
									: undefined}
								context={projectContext}
								hintOverride={setting.computedHint
									? setting.computedHint(projectStore.settings[setting.key], projectContext)
									: undefined}
								onChange={handleSettingChange} />
						{/key}
					</CardElement>
				</div>
			{/each}
		</div>
	</Card>

	{#each songsByChipType as group (group.chipType)}
		{#if group.chip}
			{@const chipSettings =
				group.chip.schema.settings?.filter((s) => s.group === 'chip') || []}
			{#if chipSettings.length > 0}
				<Card
					title="{group.chip.name} Module Settings{group.count > 1
						? ` (${group.count} songs)`
						: ''}"
					icon={IconCarbonChip}
					class="flex w-full flex-col gap-2 p-3">
					<div class="phone:items-end flex flex-wrap gap-2">
						{#each chipSettings as setting (setting.key)}
							{#if setting.startNewRow}
								<div class="h-0 min-h-0 w-full basis-full" aria-hidden="true">
								</div>
							{/if}
							{@const context = buildChipContext(group.chipType, chipSettings)}
							{@const currentValue = getChipSettingDisplayValue(
								group.chipType,
								setting,
								context
							)}
							{#if settingConditionMet(setting.showWhen, context)}
								{#if group.chipType === 'ay' && setting.type === 'toggle' && typeof setting.defaultValue === 'boolean'}
									<SettingSwitch
										label={setting.label}
										checked={currentValue === true}
										onChange={(value) =>
											handleChipSettingChange(group.chipType, setting.key, value, setting)} />
								{:else}
									<div
										class={setting.fullWidth
											? 'w-full basis-full'
											: setting.type === 'toggle'
												? ''
												: setting.type === 'select'
													? 'phone:min-w-56 flex-1'
													: 'phone:min-w-32 flex-1'}>
										<CardElement label={setting.label}>
											{#key [songs, rejectedChipSetting]}
												<DynamicField
													{setting}
													value={currentValue}
													{context}
													onChange={(key, value, s) => {
														handleChipSettingChange(
															group.chipType,
															key,
															value,
															s
														);
													}} />
											{/key}
										</CardElement>
									</div>
								{/if}
							{/if}
						{/each}
					</div>
				</Card>
			{/if}
		{/if}
	{/each}

	{#if chipsByType.length === 0 || chipsByType.every((g) => (g.chip.schema.settings?.filter((s) => s.group === 'chip') || []).length === 0)}
		{#if projectSettings.length === PROJECT_FIELDS.length}
			<div class="flex h-full items-center justify-center">
				<p class="text-sm text-[var(--color-app-text-muted)]">
					No chip-specific settings available
				</p>
			</div>
		{/if}
	{/if}
</div>
