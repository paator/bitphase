import type { Instrument } from '../../models/song';
import type {
	MixerChipCommand,
	WorkletInstrumentPayload
} from '../../services/audio/mixer-worklet-bridge';
import {
	copyMacrosForWorklet,
	MixerWorkletChipProcessor,
	onNumber,
	type ParameterHandler
} from '../base/mixer-worklet-processor';
import type { Chip } from '../types';
import type { YmfmInstrumentSpec } from './instrument-spec';

export type YmfmClockCommand = { type: 'update_clock_rate'; clockRate: number };

export class YmfmProcessor<
	Command extends MixerChipCommand = never
> extends MixerWorkletChipProcessor<YmfmClockCommand | Command> {
	constructor(
		chip: Chip,
		private readonly instrumentSpec: YmfmInstrumentSpec<unknown>
	) {
		super(chip);
	}

	protected parameterHandlers(): Record<string, ParameterHandler> {
		return {
			chipFrequency: onNumber((value) => this.sendUpdateClockRate(value)),
			interruptFrequency: onNumber((value) => this.sendUpdateIntFrequency(value)),
			tempo: onNumber((value) => this.sendUpdateTempo(value))
		};
	}

	protected sanitizeInstrument(instrument: Instrument): WorkletInstrumentPayload {
		const { id, chipType, name, macros } = instrument;
		const voice = { [this.instrumentSpec.payloadKey]: this.instrumentSpec.read(instrument) };
		const payload = { id, chipType, name, macros: copyMacrosForWorklet(macros), ...voice };
		return payload;
	}

	sendUpdateClockRate(clockRate: number): void {
		this.bridge.sendCommand({ type: 'update_clock_rate', clockRate });
	}
}
