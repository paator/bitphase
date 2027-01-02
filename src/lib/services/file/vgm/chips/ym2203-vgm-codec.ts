import type { Song } from '../../../../models/song';
import {
	YM2203_FM_SCOPE,
	YM2203_PRESCALER,
	YM2203_SSG_SCOPE
} from '../../../../chips/ym2203/schema';
import {
	createOpnPlayer,
	loadOpnRuntimeModules,
	opnClockRate,
	type OpnRegisterState,
	type OpnRuntimeModules
} from '../../../../chips/opn/runtime';
import { OPN_CHIP_SCHEMA } from '../../../../chips/opn/schema';
import type { YmfmPlayerSource } from '../../../../chips/ymfm/runtime';
import { OPN_CLOCK_DIVIDER } from '../../../../../../public/opn/opn-constants.js';
import { OpnRegisterWriter } from '../../../../../../public/opn/opn-register-writer.js';
import type { SongCaptureResult } from '../../ay/psg-export';
import type { VgmChipIndex } from '../vgm-chip-codec';
import type { VgmHeaderChip } from '../vgm-encoder';
import { AyVgmCodec } from './ay-vgm-codec';
import {
	YmfmVgmCodec,
	type VgmRegisterWrite,
	type YmfmCaptureResult,
	type YmfmVgmFormat,
	type YmfmVgmRegisterWriter
} from './ymfm-vgm-codec';

const YM2203_COMMANDS = [0x55, 0xa5] as const;
const YM2203_CLOCK_OFFSET = 0x44;
const YM2203_SSG_FLAGS_OFFSET = 0x7a;
const SSG_LEGACY_OUTPUT = 0x01;

export class Ym2203FmVgmCodec extends YmfmVgmCodec<OpnRuntimeModules, OpnRegisterState> {
	readonly chipType = 'opn';
	override readonly scope = YM2203_FM_SCOPE;
	readonly systemName = 'YM2203';
	protected readonly format: YmfmVgmFormat = {
		commands: YM2203_COMMANDS,
		clockOffset: YM2203_CLOCK_OFFSET,
		clockDivider: OPN_CLOCK_DIVIDER,
		initialWrites: [[YM2203_PRESCALER.register, 0]]
	};

	loadModules(): Promise<OpnRuntimeModules> {
		const baseUrl = import.meta.env.BASE_URL;
		return loadOpnRuntimeModules((path) => import(/* @vite-ignore */ `${baseUrl}${path}`));
	}

	protected hardwareChannelCount(): number {
		return OPN_CHIP_SCHEMA.channelLabels.length;
	}

	protected clockRate(song: Song): number {
		return opnClockRate(song);
	}

	protected createPlayer(modules: OpnRuntimeModules, source: YmfmPlayerSource) {
		return createOpnPlayer(modules, source);
	}

	protected createWriter(write: VgmRegisterWrite): YmfmVgmRegisterWriter<OpnRegisterState> {
		return new OpnRegisterWriter(write) as unknown as YmfmVgmRegisterWriter<OpnRegisterState>;
	}

	override headerChip(captures: readonly YmfmCaptureResult<OpnRegisterState>[]): VgmHeaderChip {
		return {
			...super.headerChip(captures),
			bytes: [[YM2203_SSG_FLAGS_OFFSET, SSG_LEGACY_OUTPUT]]
		};
	}
}

export class Ym2203SsgVgmCodec extends AyVgmCodec {
	override readonly scope = YM2203_SSG_SCOPE;
	override readonly systemName = 'YM2203';

	override assertDualCompatible(): void {}

	protected override appendWrite(
		commands: number[],
		register: number,
		value: number,
		chipIndex: VgmChipIndex
	): void {
		commands.push(YM2203_COMMANDS[chipIndex], register, value & 0xff);
	}

	override headerChip(_captures: readonly SongCaptureResult[]): VgmHeaderChip | null {
		return null;
	}
}

export const YM2203_VGM_CODECS = [new Ym2203FmVgmCodec(), new Ym2203SsgVgmCodec()] as const;
