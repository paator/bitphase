import { concatBytes, decodeBase64 } from '../binary';
import { borderColor, screenMessage, type TapExportSettings } from '../tap-settings';
import { tsfmPlayerBase64 } from '../z80/player-bins';
import { noPage, type TapeChunk } from '../zx-program';
import { TSFM_CHIP_COUNT, type TsfmCapture } from './capture-ym2203';
import { encodeChipStreams } from './encode-streams';
import { placeStreams } from './place-streams';
import { locationBytes } from './stream-command';

const PLAYER_ORIGIN = 0x8000;
const SETTINGS_OFFSET = 0x186;
const STREAM_STARTS_OFFSET = 0x189;

export const TSFM_PLAYER_ENTRY = 0x8183;

const tsfmPlayer = decodeBase64(tsfmPlayerBase64);

export function tsfmChunks(
	{ chips, loopFrame }: TsfmCapture,
	settings: TapExportSettings
): TapeChunk[] {
	const streams = Array.from({ length: TSFM_CHIP_COUNT }, (_, index) =>
		encodeChipStreams(chips[index] ?? [], settings.loop ? loopFrame : null)
	).flat();
	const { starts, resident, pages } = placeStreams(streams, PLAYER_ORIGIN + tsfmPlayer.length);
	const player = tsfmPlayer.slice();
	const keepsScreen = settings.screen !== null || screenMessage(settings) !== '';
	player.set(
		[borderColor(settings), Number(keepsScreen), Number(settings.meters)],
		SETTINGS_OFFSET
	);
	player.set(starts.flatMap(locationBytes), STREAM_STARTS_OFFSET);
	return [
		{ page: noPage(), address: PLAYER_ORIGIN, data: concatBytes([player, resident]) },
		...pages
	];
}
