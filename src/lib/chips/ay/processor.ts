import type { Pattern, Instrument } from '../../models/song';
import {
	copyMacrosForWorklet,
	MixerWorkletChipProcessor,
	onBoolean,
	onNumber,
	onString,
	type ParameterHandler,
	type WorkletMacro
} from '../base/mixer-worklet-processor';
import type { WorkletInstrumentPayload } from '../../services/audio/mixer-worklet-bridge';
import { isValidInstrumentSampleByteLength } from '../../utils/audio-sample-decode';
import { normalizeSamplePlaybackBounds } from './sample-region';
import { PT3_MODE_SETTING } from './song-settings';
import type { AyTimerPwmSweepShape } from './instrument';

type WorkletInstrument = {
	id: string;
	chipType: string;
	name: string;
	macros?: Record<string, WorkletMacro>;
	timerMacros?: Record<string, WorkletMacro>;
	timerPwmDuty?: number;
	timerPwmSweepMin?: number;
	timerPwmSweep?: number;
	timerPwmPreserveOnNewNote?: boolean;
	timerPwmReverseSweep?: boolean;
	timerPwmSweepStartPhase?: number;
	timerPwmSweepShape?: AyTimerPwmSweepShape;
	sampleData?: number[];
	sampleRate?: number;
	sampleStart?: number;
	sampleEnd?: number;
	sampleLoopStart?: number;
	sampleLength?: number;
	sampleLoopEnabled?: boolean;
	sampleLoop?: number;
};

export function sanitizeInstrumentForWorklet(instrument: Instrument): WorkletInstrument {
	const extended = instrument as WorkletInstrument;
	const sampleData =
		extended.sampleData?.length && isValidInstrumentSampleByteLength(extended.sampleData.length)
			? extended.sampleData.map((value) => value & 0xff)
			: undefined;
	return {
		id: instrument.id,
		chipType: instrument.chipType,
		name: instrument.name,
		macros: copyMacrosForWorklet(instrument.macros),
		timerMacros: copyMacrosForWorklet(extended.timerMacros),
		timerPwmDuty: extended.timerPwmDuty,
		timerPwmSweepMin: extended.timerPwmSweepMin,
		timerPwmSweep: extended.timerPwmSweep,
		timerPwmPreserveOnNewNote: extended.timerPwmPreserveOnNewNote,
		timerPwmSweepStartPhase: extended.timerPwmSweepStartPhase,
		timerPwmSweepShape: extended.timerPwmSweepShape,
		timerPwmReverseSweep: extended.timerPwmReverseSweep,
		...(sampleData?.length
			? (() => {
					const bounds = normalizeSamplePlaybackBounds({
						sampleData,
						sampleStart: extended.sampleStart,
						sampleEnd: extended.sampleEnd,
						sampleLoopStart: extended.sampleLoopStart,
						sampleLength: extended.sampleLength,
						sampleLoop: extended.sampleLoop
					});
					return {
						sampleData,
						sampleRate: extended.sampleRate,
						sampleStart: bounds?.start ?? 0,
						sampleEnd: bounds?.end ?? sampleData.length - 1,
						sampleLoopStart: bounds?.loopStart ?? 0,
						sampleLoopEnabled: extended.sampleLoopEnabled !== false
					};
				})()
			: {})
	};
}

type AyWorkletCommand =
	| { type: 'update_ay_frequency'; aymFrequency: number }
	| { type: 'update_chip_variant'; chipVariant: string }
	| { type: 'update_st_mixing'; stMixing: boolean }
	| { type: 'update_envelope_pitch_dithering'; enabled: boolean }
	| { type: 'update_pt3_mode'; pt3Mode: boolean }
	| { type: 'update_stereo_layout'; stereoLayout: string };

export class AYProcessor extends MixerWorkletChipProcessor<AyWorkletCommand> {
	protected parameterHandlers(): Record<string, ParameterHandler> {
		return {
			chipFrequency: onNumber((value) => this.sendUpdateAyFrequency(value)),
			interruptFrequency: onNumber((value) => this.sendUpdateIntFrequency(value)),
			tempo: onNumber((value) => this.sendUpdateTempo(value)),
			chipVariant: onString((value) => this.sendUpdateChipVariant(value)),
			stMixing: onBoolean((value) => this.sendUpdateStMixing(value)),
			envelopePitchDithering: onBoolean((enabled) =>
				this.bridge.sendCommand({ type: 'update_envelope_pitch_dithering', enabled })
			),
			[PT3_MODE_SETTING]: onBoolean((pt3Mode) =>
				this.bridge.sendCommand({ type: 'update_pt3_mode', pt3Mode })
			),
			stereoLayout: onString((value) => this.sendUpdateStereoLayout(value))
		};
	}

	protected sanitizeInstrument(instrument: Instrument): WorkletInstrumentPayload {
		return sanitizeInstrumentForWorklet(instrument);
	}

	sendUpdateAyFrequency(aymFrequency: number): void {
		this.bridge.sendCommand({ type: 'update_ay_frequency', aymFrequency });
	}

	sendUpdateChipVariant(chipVariant: string): void {
		this.bridge.sendCommand({ type: 'update_chip_variant', chipVariant });
	}

	sendUpdateStMixing(stMixing: boolean): void {
		this.bridge.sendCommand({ type: 'update_st_mixing', stMixing });
	}

	sendUpdateStereoLayout(stereoLayout: string): void {
		this.bridge.sendCommand({ type: 'update_stereo_layout', stereoLayout });
	}

	override playPreviewRow(
		pattern: Pattern,
		rowIndex: number,
		instrument?: Instrument,
		channelIndex?: number
	): void {
		if (rowIndex < 0 || rowIndex >= pattern.length) return;
		super.playPreviewRow(structuredClone(pattern), rowIndex, instrument, channelIndex);
	}
}
