import {
	createOpllPlayer,
	loadOpllRuntimeModules,
	opllClockRate,
	type OpllRegisterState,
	type OpllRuntimeModules
} from '../../../../chips/opll/runtime';
import { isOpllDrumMode, opllHardwareChannelCount } from '../../../../chips/opll/schema';
import type { YmfmPlayerSource } from '../../../../chips/ymfm/runtime';
import type { Song } from '../../../../models/song';
import { OPLL_CLOCK_DIVIDER } from '../../../../../../public/opll/opll-constants.js';
import { OpllRegisterWriter } from '../../../../../../public/opll/opll-register-writer.js';
import {
	YmfmVgmCodec,
	type VgmRegisterWrite,
	type YmfmVgmFormat,
	type YmfmVgmRegisterWriter
} from './ymfm-vgm-codec';

export class OpllVgmCodec extends YmfmVgmCodec<OpllRuntimeModules, OpllRegisterState> {
	readonly chipType = 'opll';
	readonly systemName = 'YM2413';
	protected readonly format: YmfmVgmFormat = {
		commands: [0x51, 0xa1],
		clockOffset: 0x10,
		clockDivider: OPLL_CLOCK_DIVIDER
	};

	loadModules(): Promise<OpllRuntimeModules> {
		const baseUrl = import.meta.env.BASE_URL;
		return loadOpllRuntimeModules((path) => import(/* @vite-ignore */ `${baseUrl}${path}`));
	}

	protected hardwareChannelCount(song: Song): number {
		return opllHardwareChannelCount(song);
	}

	protected clockRate(song: Song): number {
		return opllClockRate(song);
	}

	protected createPlayer(modules: OpllRuntimeModules, source: YmfmPlayerSource) {
		return createOpllPlayer(modules, source);
	}

	protected createWriter(
		write: VgmRegisterWrite,
		song: Song
	): YmfmVgmRegisterWriter<OpllRegisterState> {
		const writer = new OpllRegisterWriter(write);
		writer.setDrumMode(isOpllDrumMode(song));
		return writer as unknown as YmfmVgmRegisterWriter<OpllRegisterState>;
	}
}

export const OPLL_VGM_CODEC = new OpllVgmCodec();
