<script lang="ts">
	import SettingSwitch from './SettingSwitch.svelte';
	import type {
		ChipSchema,
		ChipSetting,
		ChipSettingSideEffect
	} from '../../chips/base/schema';
	import {
		buildChipSettingsContext,
		collectSettingSideEffects,
		resolveChipSettingDisplayValue,
		settingConditionMet
	} from '../../chips/base/chip-settings';
	import { linkedSettingUpdates } from '../../chips/composite/linked-settings';
	import { PT3_MODE_SETTING } from '../../chips/ay/song-settings';
	import { groupBySettingsScope, type SettingsGroup } from '../../models/settings-scope';
	import type { Song } from '../../models/song';
	import { PROJECT_FIELDS } from '../../models/project-fields';
	import { normalizeInitialSpeed } from '../../models/project';
	import { getChipByScope } from '../../chips/registry';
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
		onChipSettingsApplied
	}: {
		onChipSettingsApplied?: () => void;
	} = $props();

	const songs = $derived(projectStore.songs);
	let rejectedChipSetting = $state(0);

	const services: { audioService: AudioService } = getContext('container');

	type ChipSettingsGroup = SettingsGroup & { name: string; schema: ChipSchema };

	const settingsGroups = $derived(
		groupBySettingsScope(songs).flatMap((group): ChipSettingsGroup[] => {
			const chip = getChipByScope(group.scope);
			return chip ? [{ ...group, name: chip.name, schema: chip.schema }] : [];
		})
	);
	const groupSchemas = $derived(settingsGroups.map(({ schema }) => schema));

	function audioSettingsFor({ scope }: ChipSettingsGroup) {
		return services.audioService.chipSettings.forScope(scope);
	}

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
		...groupSchemas.flatMap(
			({ settings }) => settings?.filter((s) => s.group === 'project') || []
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
		const normalized =
			setting.type === 'number' ? normalizeProjectNumber(value, setting) : value;
		const writesSong = key !== 'initialSpeed' && key !== 'tempo';
		const beforeSongs = writesSong ? projectStore.cloneForHistory(projectStore.songs) : null;
		if (writesSong) {
			for (const song of songs) {
				song.shareSetting(key, normalized);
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
			for (const group of settingsGroups) {
				audioSettingsFor(group).set(key, normalized);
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

	function resolveAndPushTuningTable(group: ChipSettingsGroup) {
		const { schema, setups } = group;
		if (!schema.resolveTuningTable) return;
		const table = schema.resolveTuningTable(setups[0]!.settingValues());
		for (const setup of setups) {
			setup.tuningTable = table;
		}
		audioSettingsFor(group).set('tuningTable', [...table]);
	}

	function getChipSettingValue(group: ChipSettingsGroup, key: string): unknown {
		return group.setups[0]!.getSetting(key);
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
		group: ChipSettingsGroup,
		chipSettings: ChipSetting[]
	): Record<string, unknown> {
		const values: Record<string, unknown> = {};
		for (const setting of chipSettings) {
			values[setting.key] = sanitizeChipSettingValue(
				setting,
				chipSettingOverrides[group.scope]?.[setting.key] ??
					getChipSettingValue(group, setting.key) ??
					setting.defaultValue
			);
		}
		return buildChipSettingsContext(chipSettings, values);
	}

	function getChipSettingDisplayValue(
		group: ChipSettingsGroup,
		setting: ChipSetting,
		context: Record<string, unknown>
	): unknown {
		const baseValue = sanitizeChipSettingValue(
			setting,
			chipSettingOverrides[group.scope]?.[setting.key] ??
				getChipSettingValue(group, setting.key) ??
				setting.defaultValue
		);
		return resolveChipSettingDisplayValue(setting, baseValue, context);
	}

	function applyChipSettingValues(
		group: ChipSettingsGroup,
		updates: Record<string, unknown>,
		chipSettings: ChipSetting[]
	) {
		const audioSettings = audioSettingsFor(group);
		for (const [updateKey, updateValue] of Object.entries(updates)) {
			const currentValue = getChipSettingValue(group, updateKey);
			const audioValue = audioSettings.get(updateKey);
			const updateSetting = chipSettings.find((s) => s.key === updateKey);
			const needsSongUpdate = group.setups.some(
				(setup) => setup.getSetting(updateKey) !== updateValue
			);
			const needsAudioUpdate =
				updateSetting?.notifyAudioService &&
				(currentValue !== updateValue || audioValue !== updateValue);
			if (!needsSongUpdate && !needsAudioUpdate) continue;

			if (needsSongUpdate) {
				for (const setup of group.setups) {
					setup.setSetting(updateKey, updateValue);
				}
				chipSettingOverrides[group.scope] = {
					...(chipSettingOverrides[group.scope] ?? {}),
					[updateKey]: updateValue
				};
			}
			if (needsAudioUpdate) {
				audioSettings.set(updateKey, updateValue);
			}
		}
	}

	function applyFollowingSettings(
		group: ChipSettingsGroup,
		updates: readonly ChipSettingSideEffect[]
	): void {
		if (updates.length === 0) return;
		const { settings = [], tuningTableSettingKeys } = group.schema;
		applyChipSettingValues(
			group,
			Object.fromEntries(updates.map(({ key, value }) => [key, value])),
			settings.filter((setting) => setting.group === 'chip')
		);
		if (updates.some(({ key }) => tuningTableSettingKeys?.includes(key))) {
			resolveAndPushTuningTable(group);
			onChipSettingsApplied?.();
		}
	}

	function applyLinkedSettings(group: ChipSettingsGroup, key: string, value: unknown): void {
		const source = group.setups[0]!;
		const song = songs.find(({ setups }) => setups.includes(source));
		if (!song) return;
		for (const { setup, ...update } of linkedSettingUpdates(song, source, key, value)) {
			const linkedGroup = settingsGroups.find(({ setups }) => setups.includes(setup));
			if (linkedGroup) applyFollowingSettings(linkedGroup, [update]);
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

	async function changeEnvelopePitchDithering(
		group: ChipSettingsGroup,
		enabled: boolean
	): Promise<void> {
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
		projectStore.setEnvelopePitchDithering(group.scope, enabled);
		audioSettingsFor(group).set('envelopePitchDithering', enabled);
	}

	async function changeChannelLayout(
		group: ChipSettingsGroup,
		key: string,
		value: unknown,
		label: string
	): Promise<void> {
		const losses = songs
			.map((song, index) => ({ song, patterns: projectStore.patterns[index] ?? [] }))
			.filter(({ song }) => group.setups.includes(song))
			.map(({ song, patterns }) =>
				planChannelLayoutChange(song, patterns, group.schema, key, value)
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
		projectStore.changeChannelLayout(group.scope, key, value, label);
	}

	function handleChipSettingChange(
		group: ChipSettingsGroup,
		key: string,
		value: unknown,
		setting: ChipSetting
	) {
		const { schema, chipType, scope } = group;
		if (chipType === 'ay' && key === 'envelopePitchDithering') {
			void changeEnvelopePitchDithering(group, value === true);
			return;
		}
		if (key === PT3_MODE_SETTING) {
			void changePt3Mode(value === true);
			return;
		}
		if (settingChangesChannels(schema, group.setups[0]!, key, value)) {
			void changeChannelLayout(group, key, value, setting.label);
			return;
		}
		const beforeSongs = projectStore.cloneForHistory(projectStore.songs);
		const beforeSettings = { ...projectStore.settings };
		const normalized = sanitizeChipSettingValue(setting, value);
		const sharesInterruptFrequency =
			key === 'interruptFrequency' && typeof normalized === 'number';
		if (sharesInterruptFrequency) {
			ProjectService.shareInterruptFrequency(songs, normalized);
			projectStore.settings.interruptFrequency = normalized;
			projectStore.touchSongs();
		} else {
			for (const setup of group.setups) {
				setup.setSetting(key, normalized);
			}
			projectStore.touchSongs();
		}
		if (sharesInterruptFrequency) {
			const nextOverrides = { ...chipSettingOverrides };
			for (const { scope } of settingsGroups) {
				nextOverrides[scope] = {
					...(nextOverrides[scope] ?? {}),
					interruptFrequency: normalized
				};
			}
			chipSettingOverrides = nextOverrides;
		} else {
			chipSettingOverrides[scope] = {
				...(chipSettingOverrides[scope] ?? {}),
				[key]: normalized
			};
		}
		if (projectContextKeys.includes(key)) {
			projectContextState[key] = Number(normalized);
		}

		const chipSettings = schema.settings?.filter((s) => s.group === 'chip') ?? [];
		if (schema.tuningTableSettingKeys?.includes(key)) {
			resolveAndPushTuningTable(group);
			onChipSettingsApplied?.();
		}

		if (setting.notifyAudioService) {
			for (const target of sharesInterruptFrequency ? settingsGroups : [group]) {
				audioSettingsFor(target).set(key, normalized);
			}

			const context = buildChipContext(group, chipSettings);
			const sideEffects = collectSettingSideEffects(schema, key, normalized, context);
			applyFollowingSettings(group, sideEffects);
		}
		applyLinkedSettings(group, key, normalized);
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
		settingsGroups.forEach(resolveAndPushTuningTable);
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
									? setting.computedHint(
											projectStore.settings[setting.key],
											projectContext
										)
									: undefined}
								onChange={handleSettingChange} />
						{/key}
					</CardElement>
				</div>
			{/each}
		</div>
	</Card>

	{#each settingsGroups as group (group.scope)}
		{@const chipSettings = group.schema.settings?.filter((s) => s.group === 'chip') || []}
		{#if chipSettings.length > 0}
			<Card
				title="{group.name} Module Settings{group.setups.length > 1
					? ` (${group.setups.length} chips)`
					: ''}"
				icon={IconCarbonChip}
				class="flex w-full flex-col gap-2 p-3">
				<div class="phone:items-end flex flex-wrap gap-2">
					{#each chipSettings as setting (setting.key)}
						{#if setting.startNewRow}
							<div class="h-0 min-h-0 w-full basis-full" aria-hidden="true"></div>
						{/if}
						{@const context = buildChipContext(group, chipSettings)}
						{@const currentValue = getChipSettingDisplayValue(group, setting, context)}
						{#if !setting.hidden && settingConditionMet(setting.showWhen, context)}
							{#if group.chipType === 'ay' && setting.type === 'toggle' && typeof setting.defaultValue === 'boolean'}
								<SettingSwitch
									label={setting.label}
									checked={currentValue === true}
									onChange={(value) =>
										handleChipSettingChange(
											group,
											setting.key,
											value,
											setting
										)} />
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
													handleChipSettingChange(group, key, value, s);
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
	{/each}

	{#if groupSchemas.every(({ settings }) => !settings?.some((s) => s.group === 'chip'))}
		{#if projectSettings.length === PROJECT_FIELDS.length}
			<div class="flex h-full items-center justify-center">
				<p class="text-sm text-[var(--color-app-text-muted)]">
					No chip-specific settings available
				</p>
			</div>
		{/if}
	{/if}
</div>
