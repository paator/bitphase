import type { Chip } from '../types';

export function chipForScope(
	scope: string,
	getChip: (chipType: string) => Chip | null
): Chip | null {
	const [chipType = '', role] = scope.split('/');
	const chip = getChip(chipType);
	return role ? (chip?.parts?.find((part) => part.role === role)?.chip ?? null) : chip;
}
