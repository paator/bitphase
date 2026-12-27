import type { Instrument } from '../../models/song';
import {
	copyMacrosForWorklet,
	MixerWorkletChipProcessor,
	onNumber,
	type ParameterHandler
} from '../base/mixer-worklet-processor';
import type { WorkletInstrumentPayload } from '../../services/audio/mixer-worklet-bridge';
import { readOpllInstrument } from './instrument-spec';

export function sanitizeInstrumentForWorklet(instrument: Instrument) {
	return {
		id: instrument.id,
		chipType: instrument.chipType,
		name: instrument.name,
		macros: copyMacrosForWorklet(instrument.macros),
		opll: readOpllInstrument(instrument)
	};
}

type OpllWorkletCommand = { type: 'update_clock_rate'; clockRate: number };

export class OPLLProcessor extends MixerWorkletChipProcessor<OpllWorkletCommand> {
	protected parameterHandlers(): Record<string, ParameterHandler> {
		return {
			chipFrequency: onNumber((value) => this.sendUpdateClockRate(value)),
			interruptFrequency: onNumber((value) => this.sendUpdateIntFrequency(value)),
			tempo: onNumber((value) => this.sendUpdateTempo(value))
		};
	}

	protected sanitizeInstrument(instrument: Instrument): WorkletInstrumentPayload {
		return sanitizeInstrumentForWorklet(instrument);
	}

	sendUpdateClockRate(clockRate: number): void {
		this.bridge.sendCommand({ type: 'update_clock_rate', clockRate });
	}
}
