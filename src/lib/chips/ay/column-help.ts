export function ayPatternColumnHelp(fieldKey: string): string | null {
	switch (fieldKey) {
		case 'envelopeEffect':
			return 'Envelope Effect: Set envelope effect command (e.g., A158, 2112). Check effects list for available commands.';
		case 'envelopeValue':
			return 'Envelope Value: Set envelope generator period value. Hex: (0000-FFFF).';
		case 'envelopeShape':
			return 'Envelope Shape: Set envelope generator shape. Hex: (1-F).';
		case 'noiseValue':
			return 'Noise: Set noise generator value. Hex: (00-1F).';
		default:
			return null;
	}
}

export function pt3PatternColumnHelp(fieldKey: string): string | null {
	switch (fieldKey) {
		case 'note':
			return 'Note: Enter a note from C-1 to B-8, or OFF to silence the channel.';
		case 'instrument':
			return 'Instrument: 1-9 or A-V, separate for each AY. Works only on a row with a note. Empty (.) = keep current.';
		case 'envelopeShape':
			return 'Envelope Shape: 1-E = shape, using Env from this row. F = off, . = no change.';
		case 'table':
			return 'Ornament: 1-F, separate for each AY. Empty (.) = off next to an envelope shape (1-F), otherwise keep current.';
		case 'volume':
			return 'Volume: 1-F, . = keep previous. Use OFF in the note column for silence.';
		case 'envelopeValue':
			return 'Envelope Value: Hex (0001-FFFF), .... = 0000. Used only with an envelope shape.';
		case 'noiseValue':
			return 'Noise: Hex (00-1F). Empty (..) = 00. It does not keep the previous value.';
		case 'effect':
			return 'Effect: 1/2 slide, 3 portamento, 4/5 position, 6 on/off, 9/A envelope slide, B speed.';
		default:
			return null;
	}
}
