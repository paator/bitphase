import type { Instrument } from '../../models/song';
import {
	copyMacrosForWorklet,
	MixerWorkletChipProcessor,
	onNumber,
	onString,
	type ParameterHandler
} from '../base/mixer-worklet-processor';
import type { WorkletInstrumentPayload } from '../../services/audio/mixer-worklet-bridge';
import { copyNesDpcmFields, type NesDpcmAssignment, type NesDpcmSample } from './dpcm';
import type { NESInstrumentFields } from './instrument';

export function sanitizeInstrumentForWorklet(instrument: Instrument) {
	const extended = instrument as Instrument & Partial<NESInstrumentFields>;
	const dpcmTarget: {
		dpcmSamples?: NesDpcmSample[];
		dpcmAssignments?: (NesDpcmAssignment | null)[];
	} = {};
	copyNesDpcmFields(extended, dpcmTarget);
	return {
		id: instrument.id,
		chipType: instrument.chipType,
		name: instrument.name,
		macros: copyMacrosForWorklet(instrument.macros),
		...(dpcmTarget.dpcmSamples?.length ? dpcmTarget : {})
	};
}

type NesWorkletCommand =
	| { type: 'update_cpu_frequency'; cpuFrequency: number }
	| { type: 'update_chip_variant'; chipVariant: string };

export class NESProcessor extends MixerWorkletChipProcessor<NesWorkletCommand> {
	protected parameterHandlers(): Record<string, ParameterHandler> {
		return {
			chipFrequency: onNumber((value) => this.sendUpdateCpuFrequency(value)),
			chipVariant: onString((value) => this.sendUpdateChipVariant(value)),
			interruptFrequency: onNumber((value) => this.sendUpdateIntFrequency(value)),
			tempo: onNumber((value) => this.sendUpdateTempo(value))
		};
	}

	protected sanitizeInstrument(instrument: Instrument): WorkletInstrumentPayload {
		return sanitizeInstrumentForWorklet(instrument);
	}

	sendUpdateCpuFrequency(cpuFrequency: number): void {
		this.bridge.sendCommand({ type: 'update_cpu_frequency', cpuFrequency });
	}

	sendUpdateChipVariant(chipVariant: string): void {
		this.bridge.sendCommand({ type: 'update_chip_variant', chipVariant });
	}
}
