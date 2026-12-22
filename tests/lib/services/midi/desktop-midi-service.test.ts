import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MidiService } from '@/lib/services/midi/midi-service';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), isTauri: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }));

afterEach(() => {
	vi.resetAllMocks();
	vi.unstubAllGlobals();
});

describe('desktop MIDI input', () => {
	it('routes desktop note messages from the selected input with no Web MIDI API', async () => {
		vi.stubGlobal('navigator', {});
		vi.mocked(isTauri).mockReturnValue(true);
		const inputs = [{ id: 'device-1', name: 'Test keyboard' }];
		vi.mocked(invoke).mockResolvedValue(undefined).mockResolvedValueOnce(inputs);
		const unlisten = vi.fn();
		vi.mocked(listen).mockResolvedValueOnce(unlisten);

		const midi = new MidiService();
		const onNote = vi.fn();
		midi.setSelectedInputId('device-1');
		midi.addNoteListener(onNote);

		expect(await midi.requestAccess()).toBe(true);
		expect(midi.getInputs()).toEqual(inputs);
		expect(invoke).toHaveBeenNthCalledWith(1, 'list_midi_inputs');
		expect(invoke).toHaveBeenNthCalledWith(2, 'select_midi_input', { id: 'device-1' });
		expect(listen).toHaveBeenCalledWith('midi-note-message', expect.any(Function));

		const [, receive] = vi.mocked(listen).mock.calls[0];
		const send = (id: string, data: number[]) =>
			receive({ event: 'midi-note-message', id: 1, payload: { id, data } });
		send('device-2', [0x90, 60, 127]);
		send('device-1', [0x92, 60, 80]);
		send('device-1', [0x82, 60, 64]);
		send('device-1', [0x92, 62, 0]);

		expect(onNote.mock.calls).toEqual([
			[60, 80],
			[60, 0],
			[62, 0]
		]);
		midi.dispose();
		expect(unlisten).toHaveBeenCalledOnce();
		expect(invoke).toHaveBeenLastCalledWith('select_midi_input', { id: null });
	});
});
