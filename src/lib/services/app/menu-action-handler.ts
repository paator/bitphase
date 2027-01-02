import type { Project } from '../../models/project';
import { Pattern } from '../../models/song';
import { undoRedoStore } from '../../stores/undo-redo.svelte';
import {
	ACTION_APPLY_SCRIPT,
	ACTION_CHANGE_INSTRUMENT,
	ACTION_TRANSPOSE_SONG,
	ACTION_PLAY_FROM_BEGINNING,
	ACTION_PLAY_FROM_CURSOR,
	ACTION_PLAY_FROM_ROW,
	ACTION_PLAY_PATTERN,
	ACTION_TOGGLE_AUTO_ENVELOPE,
	ACTION_TOGGLE_ENVELOPE_AS_NOTE,
	ACTION_TOGGLE_PLAYBACK,
	ACTION_TOGGLE_EXPAND_PANEL,
	canRunPatternEditCommand,
	currentPatternEditTarget,
	isPatternSurfaceEditAction
} from '../../config/keybindings';
import { autoEnvStore } from '../../stores/auto-env.svelte';
import { editorStateStore } from '../../stores/editor-state.svelte';
import { loadDemoProject } from '../../config/demo-songs';
import type { Chip } from '../../chips/types';
import { getChipByType } from '../../chips/registry';
import {
	ACTION_CHECK_FOR_UPDATES,
	ACTION_FULL_EDITOR,
	ACTION_PHONE_VIEW,
	ACTION_RECOVER_SESSION,
	songTypeFromNewSongAction
} from '../../config/app-menu';
import { getExportFormatByAction } from '../../config/export-formats';
import { ACTION_OPEN_ANY } from '../file/project/file-import';
import type { MenuActionContext } from './menu-action-context';
import { historyFeedbackStore } from '../../stores/history-feedback.svelte';
import { projectOpeningStore } from '../../stores/project-opening.svelte';
import { projectStore } from '../../stores/project.svelte';
import { settingsStore } from '../../stores/settings.svelte';
import { viewModeStore } from '../../stores/view-mode.svelte';
import { pianoRollConflictStore } from '../../stores/piano-roll-conflicts.svelte';
import { UnsavedChanges } from './unsaved-changes';
import { hasInexactLoop } from '../playback/project-sequences';
import { SongTransposeService } from '../song/song-transpose-service';
import { instrumentIdLabel } from '../../utils/instrument-id';
import { filterInstrumentsForChip } from '../instrument/instrument-filter';

async function createNewSongFromMenu(ctx: MenuActionContext, chip: Chip): Promise<void> {
	if (!projectStore.canAddSong({ chipType: chip.type })) {
		historyFeedbackStore.show('PT3 mode allows up to three AY chips.', 'blocked');
		return;
	}
	ctx.container.audioService.stop();
	const project = ctx.getCurrentProject();
	const newSong = await ctx.projectService.createNewSong(chip, project.songs);
	newSong.defaultPatternLength = projectStore.getDefaultPatternLength();
	const { patternOrder } = projectStore.orderForSong(0);
	if (patternOrder.length > 0) {
		const refPatterns = project.songs[0]?.patterns ?? [];
		const schema = newSong.getSchema();
		const uniquePatternIds = [...new Set(patternOrder)];
		newSong.patterns = uniquePatternIds.map((id) => {
			const refPattern = refPatterns.find((p) => p.id === id);
			const length = refPattern?.length ?? newSong.defaultPatternLength;
			return new Pattern(id, length, schema);
		});
	}
	if (!projectStore.canAddSong(newSong)) {
		ctx.container.audioService.removeChipProcessor(project.songs.length);
		ctx.syncChipProcessors();
		return;
	}
	ctx.addSong(newSong);
	ctx.resetPatternEditor();
}

function describeFileFailure(action: string, error: unknown): string {
	const reason = error instanceof Error ? error.message.replace(/\.?$/, '.') : '';
	if (action === 'import-module') return `This module could not be imported. ${reason}`.trim();
	if (action === ACTION_OPEN_ANY) return `This file could not be opened. ${reason}`.trim();
	return 'This file could not be read. It may be damaged, or it may not be a Bitphase project.';
}

export function createMenuActionHandler(ctx: MenuActionContext) {
	const unsavedChanges = new UnsavedChanges();

	async function confirmReplacingProject(): Promise<boolean> {
		if (!unsavedChanges.existIn(ctx.getCurrentProject())) return true;
		const confirmed = await ctx.open(ctx.modals.confirm, {
			message:
				'The current project has changes that are not saved to a file. Replace it and lose them?'
		});
		return confirmed === true;
	}

	function replaceProject(project: Project, savedToFile = true): void {
		pianoRollConflictStore.clear();
		ctx.applyProject(project);
		ctx.resetPatternEditor();
		if (savedToFile) {
			unsavedChanges.markSaved(unsavedChanges.snapshot(ctx.getCurrentProject()));
		} else {
			unsavedChanges.markUnsaved();
		}
	}

	async function reportOpenFailure(message: string, error: unknown): Promise<void> {
		projectOpeningStore.finish();
		console.error('Failed to open a project:', error);
		await ctx
			.open(ctx.modals.message, {
				title: 'Could not open',
				message: `${message} Your current project has not been changed.`
			})
			.catch(() => undefined);
	}

	async function restoreCurrentAudio(): Promise<void> {
		const { songs, tables, instruments } = ctx.getCurrentProject();
		await ctx.projectService.restoreChipProcessorsForSongs(songs);
		ctx.container.audioService.updateTables(tables);
		ctx.container.audioService.updateInstruments(instruments);
	}

	async function prepareAudio(project: Project): Promise<boolean> {
		try {
			await ctx.projectService.restoreChipProcessorsForSongs(project.songs);
			return true;
		} catch (error) {
			await restoreCurrentAudio().catch((restoreError) =>
				console.error('Failed to restore the current audio setup:', restoreError)
			);
			await reportOpenFailure('The sound for this project could not be loaded.', error);
			return false;
		} finally {
			ctx.syncChipProcessors();
		}
	}

	async function loadProject(
		load: () => Promise<Project | null>,
		describeFailure: (error: unknown) => string
	): Promise<Project | null> {
		try {
			return await load();
		} catch (error) {
			await reportOpenFailure(describeFailure(error), error);
			return null;
		}
	}

	async function openLoadedProject(project: Project | null, savedToFile = true): Promise<void> {
		try {
			if (!project || !(await confirmReplacingProject())) return;
			ctx.container.audioService.stop();
			if (await prepareAudio(project)) replaceProject(project, savedToFile);
		} finally {
			projectOpeningStore.finish();
		}
	}

	return async function handleMenuAction(data: { action: string; songIndex?: number }) {
		try {
			const patternEditor = ctx.getPatternEditor();

			if (data.action === 'undo') {
				if (!ctx.playbackStore.isPlaying) undoRedoStore.undo();
				return;
			}

			if (data.action === 'redo') {
				if (!ctx.playbackStore.isPlaying) undoRedoStore.redo();
				return;
			}

			if (isPatternSurfaceEditAction(data.action)) {
				ctx.runPatternEditCommand(data.action);
				return;
			}

			if (data.action === 'playFromBeginning' || data.action === ACTION_PLAY_FROM_BEGINNING) {
				if (ctx.container.audioService.playing) {
					ctx.container.audioService.stop();
				}
				ctx.playback.moveToBeginning();
				ctx.playback.togglePlayback();
				return;
			}

			if (
				data.action === 'playFromCursor' ||
				data.action === ACTION_PLAY_FROM_ROW ||
				data.action === ACTION_PLAY_FROM_CURSOR
			) {
				if (ctx.container.audioService.playing) return;
				ctx.playback.playFromCursor();
				return;
			}

			if (data.action === 'togglePlayback' || data.action === ACTION_TOGGLE_PLAYBACK) {
				if (ctx.container.audioService.playing) {
					ctx.container.audioService.stop();
				} else {
					ctx.playback.togglePlayback();
				}
				return;
			}

			if (data.action === 'playPattern' || data.action === ACTION_PLAY_PATTERN) {
				if (ctx.container.audioService.playing) {
					ctx.container.audioService.stop();
				}
				ctx.playback.playPattern();
				return;
			}

			if (data.action === 'new-project') {
				if (!(await confirmReplacingProject())) return;
				ctx.container.audioService.stop();
				await ctx.clearAutobackup();
				replaceProject(await ctx.projectService.resetProject());
				return;
			}

			if (data.action === 'remove-song' && typeof data.songIndex === 'number') {
				const index = data.songIndex;
				if (index < 0 || index >= ctx.getSongsLength()) return;
				const confirmed = await ctx.open(ctx.modals.confirm, {
					message: projectStore.hasSongBanks
						? `Remove AY ${index + 1} with its patterns, instruments, and ornaments? This cannot be undone.`
						: `Remove chip (${index + 1}) with its patterns? This cannot be undone.`
				});
				if (!confirmed) return;
				ctx.container.audioService.stop();
				ctx.removeSong(index);
				const activeIndex = ctx.getActiveSongIndex();
				const nextIndex = index < activeIndex ? activeIndex - 1 : activeIndex;
				ctx.setActiveSongIndex(
					Math.min(nextIndex, Math.max(0, ctx.getSongsLength() - 1))
				);
				ctx.resetPatternEditor();
				return;
			}

			const newSongType = songTypeFromNewSongAction(data.action);
			if (newSongType !== null) {
				const chip = getChipByType(newSongType);
				if (chip) await createNewSongFromMenu(ctx, chip);
				return;
			}

			if (data.action === 'settings') {
				await ctx.open(ctx.modals.settings, {});
				return;
			}

			if (data.action === 'edit-view-tracker') {
				editorStateStore.setEditView('tracker');
				return;
			}

			if (data.action === 'edit-view-piano-roll') {
				if (settingsStore.experimentalFeatures) {
					editorStateStore.setEditView('piano-roll');
				}
				return;
			}

			if (data.action === 'appearance') {
				await ctx.open(ctx.modals.settings, { initialTabId: 'appearance' });
				return;
			}

			if (data.action === ACTION_FULL_EDITOR) {
				viewModeStore.showFullEditor();
				return;
			}

			if (data.action === ACTION_PHONE_VIEW) {
				viewModeStore.showPhoneView();
				return;
			}

			if (data.action === 'documentation') {
				await ctx.openDocumentation();
				return;
			}

			if (data.action === ACTION_CHECK_FOR_UPDATES) {
				await ctx.checkForUpdates();
				return;
			}

			if (data.action === 'about') {
				await ctx.open(ctx.modals.about, {});
				return;
			}

			if (data.action === 'effects') {
				await ctx.open(ctx.modals.effects, {});
				return;
			}

			if (data.action === ACTION_APPLY_SCRIPT) {
				if (!canRunPatternEditCommand(data.action, currentPatternEditTarget())) return;
				const hasSelection = patternEditor?.hasSelection?.() ?? false;
				const song = ctx.getCurrentProject().songs[ctx.getActiveSongIndex()];
				const result = await ctx.open(ctx.modals.userScripts, {
					hasSelection,
					schema: song?.getSchema(),
					channelLabels: song?.getEffectiveChannelLabels()
				});
				if (result && patternEditor?.applyScript) {
					patternEditor.applyScript(result);
				}
				return;
			}

			if (data.action === ACTION_CHANGE_INSTRUMENT) {
				if (ctx.playbackStore.isPlaying) return;
				if (!canRunPatternEditCommand(data.action, currentPatternEditTarget())) return;
				const song = ctx.getCurrentProject().songs[ctx.getActiveSongIndex()];
				const channelIndex = patternEditor?.getSelectedChannelIndex?.() ?? 0;
				const chipType = song?.setupForChannel(channelIndex).chipType ?? '';
				const instruments = filterInstrumentsForChip(projectStore.bankInstruments, chipType).map(
					(instrument) => ({
						id: instrument.id,
						label: instrumentIdLabel(instrument.id, projectStore.pt3Mode),
						name: instrument.name,
						color: instrument.color
					})
				);
				const instrument = await ctx.open(ctx.modals.changeInstrument, {
					instruments,
					currentInstrumentId: editorStateStore.getCurrentInstrument(chipType)
				});
				if (typeof instrument !== 'number') return;
				patternEditor?.changeSelectionInstrument?.(instrument);
				return;
			}

			if (data.action === ACTION_TRANSPOSE_SONG) {
				if (ctx.playbackStore.isPlaying) return;
				const semitones = await ctx.open(ctx.modals.transpose, {});
				if (typeof semitones !== 'number' || semitones === 0) return;
				SongTransposeService.applyToSong(ctx.getActiveSongIndex(), semitones);
				return;
			}

			if (data.action === ACTION_TOGGLE_AUTO_ENVELOPE) {
				autoEnvStore.toggle();
				return;
			}

			if (data.action === ACTION_TOGGLE_ENVELOPE_AS_NOTE) {
				editorStateStore.setEnvelopeAsNote(!editorStateStore.envelopeAsNote);
				return;
			}

			if (data.action === ACTION_TOGGLE_EXPAND_PANEL) {
				ctx.toggleExpandPanel();
				return;
			}

			if (data.action === 'save' || data.action === 'save-as') {
				if (pianoRollConflictStore.hasNotes) {
					const confirmed = await ctx.open(ctx.modals.confirm, {
						message:
							'Some overlapping notes are marked in red. Only the highest note is kept in the song, so the red notes will not be saved. Save anyway?'
					});
					if (!confirmed) return;
				}
				const project = ctx.getCurrentProject();
				const snapshot = unsavedChanges.snapshot(project);
				const saved = await ctx.handleFileExport(data.action, project);
				if (saved && data.action === 'save') unsavedChanges.markSaved(snapshot);
				return;
			}

			const exportFormat = getExportFormatByAction(data.action);
			if (exportFormat) {
				const currentProject = ctx.getCurrentProject();
				const wavSettings =
					exportFormat.id === 'wav'
						? await ctx.open(ctx.modals.wavExportSettings, { project: currentProject })
						: undefined;
				if (exportFormat.id === 'wav' && !wavSettings) return;
				const tapSettings =
					exportFormat.id === 'tap'
						? await ctx.open(ctx.modals.tapExport, { project: currentProject })
						: undefined;
				if (exportFormat.id === 'tap' && !tapSettings) return;
				await ctx.open(ctx.modals.progress, {
					project: currentProject,
					exportType: exportFormat.action,
					wavSettings,
					tapSettings
				});
				if (exportFormat.storesLoop && hasInexactLoop(currentProject)) {
					historyFeedbackStore.show(
						'The AY orders have different lengths and don’t line up again soon enough, so some AYs jump when the file loops.',
						'notice'
					);
				}
				return;
			}

			if (data.action.startsWith('open-demo:')) {
				const path = data.action.slice('open-demo:'.length);
				projectOpeningStore.start(data.action);
				await openLoadedProject(
					await loadProject(
						() => loadDemoProject(path),
						() => 'This demo song could not be loaded.'
					)
				);
				return;
			}

			if (data.action === ACTION_RECOVER_SESSION) {
				await openLoadedProject(
					await loadProject(
						ctx.readPreservedBackup,
						() => 'The previous session could not be read. Its backup is still kept.'
					),
					false
				);
				return;
			}

			await openLoadedProject(
				await loadProject(
					() =>
						ctx.handleFileImport(data.action, () =>
							projectOpeningStore.start(data.action)
						),
					(error) => describeFileFailure(data.action, error)
				)
			);
		} catch (error) {
			console.error('Failed to handle menu action:', error);
		}
	};
}
