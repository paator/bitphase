import type { Project } from '../../../models/project';
import type { Song } from '../../../models/song';
import { ST_MONO_LAYOUT, type TaymMetadata } from './taym-builder';

function resolveTuningTableLabel(song: Song): string | undefined {
	const index = song.tuningTableIndex;
	if (index === undefined) {
		return undefined;
	}
	const setting = song.getSchema()?.settings?.find((entry) => entry.key === 'tuningTableIndex');
	const option = setting?.options?.find((entry) => entry.value === index);
	if (option) {
		return option.label;
	}
	if (setting?.dynamicOption && setting.dynamicOption.value === index) {
		return setting.dynamicOption.label({ chipFrequency: song.chipFrequency });
	}
	return undefined;
}

function resolveA4Hz(song: Song): number | undefined {
	const setting = song.getSchema()?.settings?.find((entry) => entry.key === 'a4TuningHz');
	const condition = setting?.showWhen;
	if (!setting || (condition && song.getSetting(condition.key) !== condition.value)) {
		return undefined;
	}
	return song.a4TuningHz;
}

function resolveStereoLayout(song: Song): string {
	if (song.getSetting('stMixing') === true) {
		return ST_MONO_LAYOUT;
	}
	const stereoLayout = song.getSetting('stereoLayout');
	return typeof stereoLayout === 'string' ? stereoLayout : 'ABC';
}

export function buildTaymMetadata(project: Project, song: Song): TaymMetadata {
	return {
		title: project.name || undefined,
		author: project.author || undefined,
		tracker: 'Bitphase',
		stereoLayout: resolveStereoLayout(song),
		tuningTable: resolveTuningTableLabel(song),
		a4Hz: resolveA4Hz(song),
		speed: project.initialSpeed || undefined,
		tempo: project.tempo || undefined,
		patternLength: song.defaultPatternLength || undefined,
		instruments: project.instruments.map((instrument) => instrument.name)
	};
}
