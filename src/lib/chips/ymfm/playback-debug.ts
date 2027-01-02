import { formatPlaybackFrequencyHz, type PlaybackDebugMetricSpec } from '../base/playback-debug';

export const FM_PLAYBACK_METRICS: PlaybackDebugMetricSpec[] = [
	{
		key: 'tone',
		label: 'Freq',
		icon: 'tone',
		accentClass: 'text-[var(--color-pattern-note)]',
		formatHz: formatPlaybackFrequencyHz
	}
];
