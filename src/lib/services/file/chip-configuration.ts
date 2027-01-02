import { getCoreChipByScope } from '../../chips/core-chips';

export type ChipConfiguration = Readonly<Record<string, number>>;

export function buildChipConfiguration(scopes: readonly string[]): ChipConfiguration {
	const config: Record<string, number> = {};
	for (const scope of scopes) {
		config[scope] = (config[scope] ?? 0) + 1;
	}
	return config;
}

export function chipCount(config: ChipConfiguration, chipType: string): number {
	return Object.entries(config)
		.filter(([scope]) => (getCoreChipByScope(scope)?.type ?? scope) === chipType)
		.reduce((total, [, count]) => total + count, 0);
}

export function totalChipCount(config: ChipConfiguration): number {
	return Object.values(config).reduce((total, count) => total + count, 0);
}
