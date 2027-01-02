import { onNumber, type ParameterHandler } from '../base/mixer-worklet-processor';
import type { Chip } from '../types';
import { YmfmProcessor } from '../ymfm/processor';
import { OPN_INSTRUMENT_SPEC } from './instrument-spec';
import { OPN_FM_LEVEL_SETTING, opnOutputLevel } from './song-settings';

type OutputLevelCommand = { type: 'update_output_level'; level: number };

export class OPNProcessor extends YmfmProcessor<OutputLevelCommand> {
	constructor(chip: Chip) {
		super(chip, OPN_INSTRUMENT_SPEC);
	}

	protected parameterHandlers(): Record<string, ParameterHandler> {
		return {
			...super.parameterHandlers(),
			[OPN_FM_LEVEL_SETTING]: onNumber((value) => this.sendUpdateOutputLevel(value))
		};
	}

	sendUpdateOutputLevel(fmLevel: number): void {
		const level = opnOutputLevel(fmLevel);
		this.bridge.sendCommand({ type: 'update_output_level', level });
	}
}
