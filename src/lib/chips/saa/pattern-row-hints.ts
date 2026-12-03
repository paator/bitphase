import { describeSaaEnvelope } from './envelope';
import { describeSaaNoise } from './noise';

const BLANK_HINT = 'blank, keeps current';

export function describeSaaPatternRowField(fieldKey: string, value: unknown): string | null {
	switch (fieldKey) {
		case 'env0':
		case 'env1':
			return typeof value === 'number' ? describeSaaEnvelope(value) : BLANK_HINT;
		case 'noise0':
			return typeof value === 'number' ? describeSaaNoise(value, 'A') : BLANK_HINT;
		case 'noise1':
			return typeof value === 'number' ? describeSaaNoise(value, 'D') : BLANK_HINT;
		default:
			return null;
	}
}
