<script lang="ts">
	import { invoke, isTauri } from '@tauri-apps/api/core';
	import MenuBar from './lib/components/Menu/MenuBar.svelte';
	import './app.css';
	import { buildMenuItems, toPhoneMenuItems } from './lib/config/app-menu';
	import { buildChipConfiguration } from './lib/services/file/chip-configuration';
	import { handleFileImport } from './lib/services/file/project/file-import';
	import { handleFileExport } from './lib/services/file/project/file-export';
	import PatternEditor from './lib/components/Song/PatternEditor.svelte';
	import ModalContainer from './lib/components/Modal/ModalContainer.svelte';
	import { open } from './lib/services/modal/modal-service';
	import { setContext } from 'svelte';
	import { AudioService } from './lib/services/audio/audio-service';
	import { bindAudioUi } from './lib/services/audio/audio-ui-binding';
	import { syncProjectChipSettingsToAudio } from './lib/services/audio/project-chip-settings-sync';
	import ConfirmModal from './lib/components/Modal/ConfirmModal.svelte';
	import MessageModal from './lib/components/Modal/MessageModal.svelte';
	import SettingsModal from './lib/components/Settings/SettingsModal.svelte';
	import AboutModal from './lib/components/Modal/AboutModal.svelte';
	import EffectsModal from './lib/components/Modal/EffectsModal.svelte';
	import UserScriptsModal from './lib/components/Modal/UserScriptsModal.svelte';
	import TransposeSongModal from './lib/components/Modal/TransposeSongModal.svelte';
	import ChangeInstrumentModal from './lib/components/Modal/ChangeInstrumentModal.svelte';
	import WavExportSettingsModal from './lib/components/Modal/WavExportSettingsModal.svelte';
	import TapExportModal from './lib/components/Modal/TapExportModal.svelte';
	import ProgressModal from './lib/components/Modal/ProgressModal.svelte';
	import { ProjectService } from './lib/services/project/project-service';
	import SongView from './lib/components/Song/SongView.svelte';
	import { playbackStore } from './lib/stores/playback.svelte';
	import { settingsStore } from './lib/stores/settings.svelte';
	import { editorStateStore } from './lib/stores/editor-state.svelte';
	import { themeStore } from './lib/stores/theme.svelte';
	import { themeService } from './lib/services/theme/theme-service';
	import { themeEditorStore } from './lib/stores/theme-editor.svelte';
	import ThemeEditorModal from './lib/components/Theme/ThemeEditorModal.svelte';
	import { onDestroy, tick } from 'svelte';
	import { keybindingsStore } from './lib/stores/keybindings.svelte';
	import { ShortcutString } from './lib/utils/shortcut-string';
	import {
		ACTION_PLAY_FROM_ROW,
		ACTION_OCTAVE_UP,
		ACTION_OCTAVE_DOWN,
		GLOBAL_ACTION_IDS,
		canRunPatternEditCommand,
		currentPatternEditTarget
	} from './lib/config/keybindings';
	import { isEditableElement } from './lib/utils/shortcut-input-exclusion';
	import { autobackupService } from './lib/services/backup/autobackup-service';
	import { readPersistedProjectSignals } from './lib/services/backup/persisted-project-signals';
	import { openEditingSession } from './lib/services/app/session-recovery';
	import { runAppBootstrap } from './lib/app-bootstrap';
	import { createMenuActionHandler } from './lib/services/app/menu-action-handler';
	import type { MenuActionContext } from './lib/services/app/menu-action-context';
	import { SongSession } from './lib/services/song-session/song-session.svelte';
	import { viewModeStore } from './lib/stores/view-mode.svelte';
	import PhoneShell from './lib/components/Phone/PhoneShell.svelte';
	import { projectStore } from './lib/stores/project.svelte';
	import HistoryFeedback from './lib/components/History/HistoryFeedback.svelte';
	import { undoRedoStore } from './lib/stores/undo-redo.svelte';

	runAppBootstrap();

	const desktop = isTauri();
	let desktopUpdateStatus = $state('');

	let lastAppliedThemeId = $state<string | null>(null);

	$effect(() => {
		if (desktop || !('serviceWorker' in navigator)) return;
		const register = () => {
			void navigator.serviceWorker.register('/sw.js');
		};
		if (document.readyState === 'complete') {
			register();
			return;
		}
		window.addEventListener('load', register);
		return () => window.removeEventListener('load', register);
	});

	$effect(() => {
		const activeThemeId = themeStore.activeThemeId;
		if (activeThemeId === lastAppliedThemeId) return;

		const activeTheme = themeStore.getActiveTheme();
		if (activeTheme) {
			lastAppliedThemeId = activeThemeId;
			themeService.applyTheme(activeTheme);
		}
	});

	let container: { audioService: AudioService } = $state({
		audioService: bindAudioUi(new AudioService())
	});

	const projectService = new ProjectService(container.audioService);
	const session = new SongSession(container.audioService);
	session.attach();

	async function openDocumentation(): Promise<void> {
		if (desktop) await invoke('open_documentation');
		else window.open('/docs/', '_blank', 'noopener,noreferrer');
	}

	let desktopUpdateCheck: Promise<() => Promise<void>> | null = null;

	async function checkForUpdates(): Promise<void> {
		desktopUpdateCheck ??= import('./lib/services/desktop/updates').then(
			({ createDesktopUpdateCheck }) =>
				createDesktopUpdateCheck(
					async () => {
						container.audioService.stop();
						if (projectStore.initialized) {
							await autobackupService.flushAutobackup(() =>
								projectStore.getCurrentProject()
							);
						}
					},
					(status) => (desktopUpdateStatus = status)
				)
		);
		try {
			await (await desktopUpdateCheck)();
		} catch (error) {
			desktopUpdateCheck = null;
			throw error;
		}
	}

	onDestroy(() => {
		void container.audioService.dispose();
	});
	$effect(() => {
		const volume = settingsStore.volume;
		container.audioService.setVolume(volume);
	});

	$effect(() => {
		const envelopeAsNote = settingsStore.envelopeAsNote;
		editorStateStore.setEnvelopeAsNote(envelopeAsNote);
	});

	$effect(() => {
		const uiFontFamily = settingsStore.uiFontFamily;
		if (uiFontFamily) {
			const isGeneric = uiFontFamily === 'monospace' || uiFontFamily === 'sans-serif';
			const fontStack = isGeneric ? uiFontFamily : `"${uiFontFamily}"`;
			document.documentElement.style.setProperty('--font-sans', `${fontStack}, sans-serif`);
			document.documentElement.style.setProperty('--font-mono', `${fontStack}, monospace`);
		}
	});

	let songView: SongView | null = $state(null);
	let startupAttempt = $state(0);
	let startupFailure = $state<string | null>(null);
	let startupBusy = $state(false);
	let startupToken = 0;
	let hasRecoverableSession = $state(false);

	const menuItems = $derived.by(() => {
		undoRedoStore.nextUndoLabel;
		undoRedoStore.nextRedoLabel;
		const chipTypes = projectStore.songs
			.map((s) => s.chipType)
			.filter((t): t is string => t !== undefined);
		return buildMenuItems(
			buildChipConfiguration(chipTypes),
			settingsStore.experimentalFeatures,
			desktop,
			projectStore.initialized && hasRecoverableSession,
			viewModeStore.isPhone
		);
	});

	async function loadInitialSession(): Promise<void> {
		const token = ++startupToken;
		startupBusy = true;
		try {
			const result = await openEditingSession({
				readBackup: () => autobackupService.getAutobackup(),
				restoreAudio: (project) =>
					projectService.restoreChipProcessorsForSongs(project.songs),
				createProject: () => projectService.resetProject(),
				publish: (project, source) => {
					if (source === 'backup') {
						ProjectService.ensureChipSettingsConsistency(project.songs);
					}
					projectStore.applyProject(project);
				},
				rollbackAudio: () => {
					container.audioService.clearChipProcessors();
				}
			});
			if (token !== startupToken || projectStore.initialized) return;
			session.syncChipProcessors();
			if (result.status === 'failed') {
				startupFailure = result.message;
				return;
			}
			startupFailure = null;
			projectStore.initialized = true;
		} finally {
			if (token === startupToken) startupBusy = false;
		}
	}

	async function startFreshSession(): Promise<void> {
		const token = ++startupToken;
		startupBusy = true;
		startupFailure = null;
		try {
			await autobackupService.preserveLatestAutobackup();
			if (token !== startupToken) return;
			const project = await projectService.resetProject();
			if (token !== startupToken) return;
			await autobackupService.clearAutobackup();
			if (token !== startupToken) return;
			session.syncChipProcessors();
			projectStore.applyProject(project);
			autobackupService.saveAutobackup(project);
			startupFailure = null;
			projectStore.initialized = true;
		} catch (error) {
			console.error('Failed to start a new project', error);
			if (token !== startupToken) return;
			startupFailure = 'A new project could not be created. The saved backup was kept.';
		} finally {
			if (token === startupToken) startupBusy = false;
		}
	}

	$effect(() => {
		if (projectStore.initialized) return;
		startupAttempt;
		void loadInitialSession();
	});

	$effect(() => {
		if (!projectStore.initialized) return;
		void autobackupService.hasPreservedAutobackup().then(
			(available) => (hasRecoverableSession = available),
			(error) => console.error('Failed to look for an earlier session', error)
		);
	});

	$effect(() => {
		if (!projectStore.initialized) return;
		void readPersistedProjectSignals(projectStore);
		$state.snapshot(projectStore.settings);
		$state.snapshot(projectStore.tables);
		$state.snapshot(projectStore.instruments);
		autobackupService.scheduleAutobackup(() => projectStore.getCurrentProject());
	});

	$effect(() => {
		if (!projectStore.initialized) return;
		function saveOnUnload() {
			autobackupService.saveAutobackup(projectStore.getCurrentProject());
		}
		window.addEventListener('beforeunload', saveOnUnload);
		window.addEventListener('pagehide', saveOnUnload);
		return () => {
			window.removeEventListener('beforeunload', saveOnUnload);
			window.removeEventListener('pagehide', saveOnUnload);
		};
	});

	$effect(() => {
		container.audioService.updateTables(projectStore.tables);
	});

	$effect(() => {
		container.audioService.updateInstruments(projectStore.instruments);
	});

	$effect(() => {
		if (projectStore.songs.length === 0) return;

		ProjectService.ensureChipSettingsConsistency(projectStore.songs);
		const sharedInterruptFrequency = projectStore.songs[0]?.interruptFrequency;
		if (
			sharedInterruptFrequency > 0 &&
			projectStore.settings.interruptFrequency !== sharedInterruptFrequency
		) {
			projectStore.settings.interruptFrequency = sharedInterruptFrequency;
		}

		syncProjectChipSettingsToAudio(
			container.audioService,
			projectStore.songs,
			projectStore.settings
		);
	});

	let patternEditor: PatternEditor | null = $state(null);

	const menuActionContext: MenuActionContext = {
		playback: session,
		getPatternEditor: () => patternEditor,
		getCurrentProject: () => projectStore.getCurrentProject(),
		applyProject: (project) => {
			ProjectService.ensureChipSettingsConsistency(project.songs);
			projectStore.applyProject(project);
		},
		removeSong: (index) => {
			projectStore.removeSong(index);
			container.audioService.removeChipProcessor(index);
			container.audioService.updateInstruments(projectStore.instruments);
			session.syncChipProcessors();
		},
		addSong: (song) => {
			projectStore.addSong(song);
			session.syncChipProcessors();
		},
		setActiveSongIndex: (index) => {
			session.activeSongIndex = index;
		},
		getSongsLength: () => projectStore.songs.length,
		getActiveSongIndex: () => session.activeSongIndex,
		container,
		projectService,
		playbackStore,
		modals: {
			confirm: ConfirmModal,
			message: MessageModal,
			settings: SettingsModal,
			about: AboutModal,
			effects: EffectsModal,
			userScripts: UserScriptsModal,
			transpose: TransposeSongModal,
			changeInstrument: ChangeInstrumentModal,
			wavExportSettings: WavExportSettingsModal,
			tapExport: TapExportModal,
			progress: ProgressModal
		},
		open: open as MenuActionContext['open'],
		handleFileImport,
		handleFileExport,
		readPreservedBackup: () => autobackupService.getPreservedAutobackup(),
		clearAutobackup: () => autobackupService.clearAutobackup(),
		resetPatternEditor: () => {
			session.reset();
			songView?.resetEditorState?.();
		},
		syncChipProcessors: () => session.syncChipProcessors(),
		checkForUpdates,
		openDocumentation,
		toggleExpandPanel: () => {
			songView?.toggleExpandPanel?.();
		},
		runPatternEditCommand: (action) => {
			if (!canRunPatternEditCommand(action, currentPatternEditTarget())) return;
			if (songView) songView.runVisibleEditCommand(action);
			else patternEditor?.runEditorCommand(action);
		}
	};

	const baseHandleMenuAction = createMenuActionHandler(menuActionContext);

	async function handleMenuAction(data: { action: string; songIndex?: number }) {
		await baseHandleMenuAction(data);
		session.syncChipProcessors();
	}

	setContext('container', container);

	let enterPlayFromRowActive = $state(false);

	function handleGlobalKeyDown(event: KeyboardEvent) {
		if (event.defaultPrevented) return;
		if (isEditableElement(event.target)) return;
		const shortcut = ShortcutString.fromEvent(event);
		const action = keybindingsStore.getActionForShortcut(shortcut);
		if (action !== null && GLOBAL_ACTION_IDS.has(action)) {
			event.preventDefault();
			if (action === ACTION_OCTAVE_UP) {
				if (editorStateStore.octave < 8) {
					editorStateStore.setOctave(editorStateStore.octave + 1);
				}
				return;
			}
			if (action === ACTION_OCTAVE_DOWN) {
				if (editorStateStore.octave > 1) {
					editorStateStore.setOctave(editorStateStore.octave - 1);
				}
				return;
			}
			if (action === ACTION_PLAY_FROM_ROW && !event.repeat) {
				enterPlayFromRowActive = true;
			}
			handleMenuAction({ action });
		}
	}

	function handleGlobalKeyUp(event: KeyboardEvent) {
		if (event.key !== 'Enter') return;
		const shortcut = ShortcutString.fromEvent(event);
		const action = keybindingsStore.getActionForShortcut(shortcut);
		if (action !== ACTION_PLAY_FROM_ROW) return;
		const shouldStop =
			enterPlayFromRowActive || (patternEditor?.isEnterPlayFromRowActive?.() ?? false);
		if (shouldStop) {
			enterPlayFromRowActive = false;
			patternEditor?.clearEnterPlayFromRowState?.();
			container.audioService.stop();
		}
	}
</script>

<svelte:window onkeydown={handleGlobalKeyDown} onkeyup={handleGlobalKeyUp} />

<main
	class="flex {viewModeStore.showsPhoneView
		? 'h-dvh'
		: 'h-screen'} flex-col gap-1 overflow-hidden bg-[var(--color-app-surface-secondary)] font-sans text-xs text-[var(--color-app-text-primary)]">
	{#if !viewModeStore.showsPhoneView}
		<MenuBar {menuItems} onAction={handleMenuAction} />
	{/if}
	{#if desktopUpdateStatus}
		<p role="status" class="px-2 py-1 text-[var(--color-app-text-secondary)]">
			{desktopUpdateStatus}
		</p>
	{/if}
	<div class="flex-1 overflow-hidden">
		{#if projectStore.initialized && viewModeStore.showsPhoneView}
			<PhoneShell
				bind:patternEditor
				{session}
				menuItems={toPhoneMenuItems(menuItems)}
				onaction={handleMenuAction} />
		{:else if projectStore.initialized}
			<SongView
				bind:this={songView}
				bind:patternEditor
				{session}
				onaction={handleMenuAction} />
		{:else if startupFailure}
			<div class="flex h-full items-center justify-center p-6">
				<div
					class="flex w-full max-w-md flex-col gap-3 border border-[var(--color-app-border)] bg-[var(--color-app-surface)] p-4">
					<p class="text-sm text-[var(--color-app-text-primary)]">
						Couldn't restore the last session
					</p>
					<p class="text-[var(--color-app-text-secondary)]">{startupFailure}</p>
					<div class="flex gap-2">
						<button
							type="button"
							class="border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] px-3 py-1 text-[var(--color-app-text-primary)] disabled:opacity-50"
							disabled={startupBusy}
							onclick={() => startupAttempt++}>
							Retry
						</button>
						<button
							type="button"
							class="border border-[var(--color-app-border)] bg-[var(--color-app-surface-secondary)] px-3 py-1 text-[var(--color-app-text-primary)] disabled:opacity-50"
							disabled={startupBusy}
							onclick={() => void startFreshSession()}>
							Start with a new project
						</button>
					</div>
				</div>
			</div>
		{/if}
	</div>
	<ModalContainer />
	<HistoryFeedback />

	{#if themeEditorStore.editingTheme}
		<ThemeEditorModal
			theme={themeEditorStore.editingTheme.theme}
			isNew={themeEditorStore.editingTheme.isNew}
			resolve={async () => {
				const callback = themeEditorStore.onSaveCallback;
				themeEditorStore.setEditingTheme(null, false);
				await tick();
				callback?.();
			}}
			dismiss={() => {
				themeEditorStore.setEditingTheme(null, false);
			}} />
	{/if}
</main>
