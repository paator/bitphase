import { describe, expect, it, vi } from 'vitest';
import { AY_CHIP } from '@/lib/chips/ay/core';
import { NES_CHIP } from '@/lib/chips/nes/core';
import { SAA_CHIP } from '@/lib/chips/saa/core';
import type { Chip } from '@/lib/chips/types';
import { MixerWorkletChipProcessor } from '@/lib/chips/base/mixer-worklet-processor';
import { ChipSettings } from '@/lib/services/audio/chip-settings';
import { Instrument, Pattern } from '@/lib/models/song';

function processorFor(chip: Chip) {
	const processor = chip.processorMap(chip) as MixerWorkletChipProcessor;
	const bridge = (processor as unknown as { bridge: { sendCommand: (command: unknown) => void } })
		.bridge;
	const sendCommand = vi.spyOn(bridge, 'sendCommand').mockImplementation(() => {});
	return { processor, sent: () => sendCommand.mock.calls.map(([command]) => command) };
}

describe('MixerWorkletChipProcessor', () => {
	it('backs every registered chip processor', () => {
		for (const chip of [AY_CHIP, NES_CHIP, SAA_CHIP]) {
			expect(chip.processorMap(chip)).toBeInstanceOf(MixerWorkletChipProcessor);
		}
	});

	it('routes chip-specific parameters to the chip command', () => {
		const ay = processorFor(AY_CHIP);
		ay.processor.updateParameter('chipFrequency', 1773400);
		ay.processor.updateParameter('stMixing', true);
		expect(ay.sent()).toEqual([
			{ type: 'update_ay_frequency', aymFrequency: 1773400 },
			{ type: 'update_st_mixing', stMixing: true }
		]);

		const nes = processorFor(NES_CHIP);
		nes.processor.updateParameter('chipFrequency', 1789773);
		nes.processor.updateParameter('chipVariant', 'PAL');
		expect(nes.sent()).toEqual([
			{ type: 'update_cpu_frequency', cpuFrequency: 1789773 },
			{ type: 'update_chip_variant', chipVariant: 'PAL' }
		]);

		const saa = processorFor(SAA_CHIP);
		saa.processor.updateParameter('chipFrequency', 8_000_000);
		expect(saa.sent()).toEqual([{ type: 'update_clock_rate', clockRate: 8_000_000 }]);
	});

	it('handles channel mutes and ignores unknown or mistyped parameters', () => {
		const { processor, sent } = processorFor(SAA_CHIP);
		processor.setChannelMute(3, true);
		processor.updateParameter('chipFrequency', 'fast');
		processor.updateParameter('stereoLayout', 'ABC');
		expect(sent()).toEqual([{ type: 'set_channel_mute', channelIndex: 3, muted: true }]);
	});

	it('subscribes to chip parameters and the tuning table', () => {
		const { processor, sent } = processorFor(NES_CHIP);
		const settings = new ChipSettings();
		settings.set('tempo', 120);
		settings.set('commandDelayStyle', 'bitphase');
		processor.subscribeToSettings(settings);
		settings.set('tuningTable', [1, 2, 3]);
		processor.unsubscribeFromSettings();
		settings.set('tempo', 90);
		expect(sent()).toEqual([
			{ type: 'update_tempo', tempo: 120 },
			{ type: 'update_command_delay_style', commandDelayStyle: 'bitphase' },
			{ type: 'init_tuning_table', tuningTable: [1, 2, 3] }
		]);
	});

	it('sends chip-sanitized instruments and keeps AY preview bounds checks', () => {
		const { processor, sent } = processorFor(AY_CHIP);
		const instrument = new Instrument('01', 'Lead', 'ay');
		instrument.macros = { volume: { values: [15], loop: 0, release: 0 } };
		processor.sendInitInstruments([instrument]);
		processor.playPreviewRow(new Pattern(0, 4, AY_CHIP.schema), 9, instrument);

		const commands = sent() as Array<{ type: string; instruments?: unknown[] }>;
		expect(commands).toHaveLength(1);
		expect(commands[0]!.type).toBe('init_instruments');
		expect(commands[0]!.instruments![0]).toMatchObject({
			id: '01',
			macros: { volume: { values: [15], loop: 0, release: 0 } }
		});
	});
});
