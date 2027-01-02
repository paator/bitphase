import { AY_CHIP_SCHEMA } from './ay/schema';
import type { ChipSchema } from './base/schema';
import { DEFAULT_CHIP_TYPE, type ChipType } from './chip-registration';
import { NES_CHIP_SCHEMA } from './nes/schema';
import { OPLL_CHIP_SCHEMA } from './opll/schema';
import { OPN_CHIP_SCHEMA } from './opn/schema';
import { SAA_CHIP_SCHEMA } from './saa/schema';
import { ym2203ChipSchema } from './ym2203/schema';

const CHIP_SCHEMAS = {
	get ay() {
		return AY_CHIP_SCHEMA;
	},
	get nes() {
		return NES_CHIP_SCHEMA;
	},
	get saa() {
		return SAA_CHIP_SCHEMA;
	},
	get opll() {
		return OPLL_CHIP_SCHEMA;
	},
	get opn() {
		return OPN_CHIP_SCHEMA;
	},
	get ym2203() {
		return ym2203ChipSchema();
	}
} satisfies Record<ChipType, ChipSchema>;

export function schemaForChip(chipType: string | undefined | null): ChipSchema {
	if (chipType && Object.hasOwn(CHIP_SCHEMAS, chipType)) {
		return CHIP_SCHEMAS[chipType as ChipType];
	}
	return CHIP_SCHEMAS[DEFAULT_CHIP_TYPE];
}
