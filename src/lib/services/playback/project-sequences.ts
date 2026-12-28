import { Project } from '../../models/project';
import { SequenceClock, combineSequenceLoops } from './sequence-clock';

export interface IndependentPlaybackPlan {
	loopStartTick: number;
	loopTicks: number;
	firstPassTicks: number;
	isExactLoop: boolean;
}

export function projectForSong(project: Project, songIndex: number): Project {
	const sequence = project.songs[songIndex]?.sequence;
	if (!sequence) return project;
	return new Project(
		project.name,
		project.author,
		project.songs,
		sequence.loopPointId,
		sequence.patternOrder,
		project.tables,
		sequence.patternOrderColors,
		project.instruments,
		sequence.initialSpeed,
		project.tempo,
		project.notes
	);
}

export function planIndependentPlayback(
	project: Project,
	songIndices: readonly number[]
): IndependentPlaybackPlan | null {
	if (songIndices.length < 2 || !songIndices.some((index) => project.songs[index]?.sequence)) {
		return null;
	}
	const clocks = songIndices.map(
		(index) => new SequenceClock(project.songs[index].patterns, projectForSong(project, index))
	);
	const loop = combineSequenceLoops(clocks);
	return {
		loopStartTick: loop.startTick,
		loopTicks: loop.ticks,
		isExactLoop: loop.exact,
		firstPassTicks: Math.max(...clocks.map((clock) => clock.firstPassTicks))
	};
}

export function hasInexactLoop(project: Project): boolean {
	return planIndependentPlayback(project, [...project.songs.keys()])?.isExactLoop === false;
}
