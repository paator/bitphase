import { partLanes, partPattern, partRoles } from '../../chips/composite/part-lanes';
import type { Project } from '../../models/project';
import { Song } from '../../models/song';

function splitSong(song: Song): Song[] {
	if (!song.parts) return [song];
	const schema = song.getSchema()!;
	const { title, author, sequence, defaultPatternLength, commandDelayStyle } = song;
	const roles = partRoles(schema, song.virtualChannelRoles);
	return partLanes(schema, song.virtualChannelMap).map((lane, index) => {
		const { role: _, ...settings } = song.parts![index]!;
		return Object.assign(new Song(lane.schema, song.parts![index]!.settingsScope), settings, {
			title,
			author,
			sequence,
			defaultPatternLength,
			commandDelayStyle,
			patterns: song.patterns.map((pattern) => partPattern(pattern, lane)),
			virtualChannelMap: lane.virtualChannelMap,
			virtualChannelRoles: roles[index]!
		});
	});
}

export function splitChipParts(project: Project): Project {
	if (!project.songs.some(({ parts }) => parts)) return project;
	return Object.assign(Object.create(Object.getPrototypeOf(project)), project, {
		songs: project.songs.flatMap(splitSong)
	});
}

export function songIndexPerPart(project: Project): number[] {
	return project.songs.flatMap(({ setups }, index) => setups.map(() => index));
}
