export function saaPatternColumnHelp(fieldKey: string): string | null {
	switch (fieldKey) {
		case 'left':
			return 'Left volume: Set the left output level (1-F), 0 = silence, . = keep previous.';
		case 'right':
			return 'Right volume: Set the right output level (1-F), 0 = silence, . = keep previous.';
		case 'env0':
			return 'Envelope C. 00 is off. Blank keeps the current mode.';
		case 'env1':
			return 'Envelope F. 00 is off. Blank keeps the current mode.';
		case 'noise0':
			return 'Noise A-C. 0 high, 1 mid, 2 low, 3 locked to A. Blank keeps the current clock.';
		case 'noise1':
			return 'Noise D-F. 0 high, 1 mid, 2 low, 3 locked to D. Blank keeps the current clock.';
		default:
			return null;
	}
}
