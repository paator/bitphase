export interface Pt3ModeSection {
	title: string;
	items: string[];
}

export interface Pt3ModeGuide {
	title: string;
	intro: string;
	sections: Pt3ModeSection[];
	note: string;
	confirmLabel: string;
}

const UNDO_NOTE = 'You can undo this until you add or remove a chip, or close the project.';

function enableGuide(songCount: number): Pt3ModeGuide {
	return {
		title: 'Turn on PT3 compatibility mode?',
		intro: 'The song will follow ProTracker 3.7 rules, as in Vortex Tracker II, so you can export it as a .pt3 file.',
		sections: [
			{
				title: 'Not available in this mode',
				items: [
					'Chips other than AY. A project can have up to three AY chips.',
					'Samples, timer effects (such as PWM), virtual channels, and ST mixing.',
					'Vibrato, arpeggio, volume slide, detune, note delay, auto-envelope, song end, and effects that read from a table.',
					'More than one effect per channel on a row.',
					'BPM tempo, custom tuning, release notes, and additive tables.',
					'Envelope shapes inside instruments.'
				]
			},
			{
				title: 'Limits',
				items: [
					'31 instruments (1–V) of up to 64 steps, and 15 ornaments (1–F), for each AY.',
					'85 patterns for each AY, and 32 characters each for title and author.'
				]
			},
			{
				title: 'What changes in your song',
				items: [
					'Envelope pitch dithering turns off. All AY patterns lose their fractions as periods round to the nearest whole number (minimum 1).',
					'Tables are called ornaments.',
					'Commands delay style changes to VortexTracker. If the song used the Bitphase style, slides with step length 0 get step length 1, so they sound the same.',
					'Empty noise cells mean 00, and an envelope shape turns the ornament off unless the row sets one. Bitphase rewrites these cells to keep the sound as close as possible.',
					'An instrument number on a row without a note does nothing. Where a note is already playing, Bitphase writes it again on that row.',
					'Speed is B.XY, portamento is 3XYZ, and envelope slides are 9XYZ and AXYZ in a channel. If a channel has two effects on a row, the extra speed or envelope slide moves to a free channel.',
					...(songCount > 1
						? [
								'Each AY gets its own pattern order, speed, instruments, and ornaments. They start as copies; after that, edits affect only that AY.'
							]
						: [])
				]
			}
		],
		note: `${UNDO_NOTE} Turning the mode off later does not bring back the exact original, so save a copy first.`,
		confirmLabel: 'Turn on'
	};
}

function disableGuide(songCount: number): Pt3ModeGuide {
	return {
		title: 'Turn off PT3 compatibility mode?',
		intro: 'All Bitphase features become available again. You can’t export to .pt3 while the mode is off.',
		sections: [
			{
				title: 'What changes in your song',
				items: [
					'Ornaments are called tables again.',
					'An empty noise or table cell keeps the previous value. Bitphase rewrites these cells to keep the sound as close as possible.',
					'Instrument numbers on rows without a note are removed, because they had no effect.',
					'Speed is S.XY and portamento is PXYZ. Envelope slides move to the Efx column.',
					...(songCount > 1
						? [
								'All AYs share one pattern order. Pattern numbers, pattern lengths, and speed commands can change.',
								'All AYs share one list of instruments and tables. Some get new numbers, and identical ones are merged.'
							]
						: [])
				]
			}
		],
		note: `${UNDO_NOTE} Turning the mode on again does not bring back the exact original, so save a copy first.`,
		confirmLabel: 'Turn off'
	};
}

export function pt3ModeGuide(enabled: boolean, songCount: number): Pt3ModeGuide {
	return enabled ? enableGuide(songCount) : disableGuide(songCount);
}
