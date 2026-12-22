import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';

const NOTE_ON_STATUS_MIN = 0x90;
const NOTE_ON_STATUS_MAX = 0x9f;
const NOTE_OFF_STATUS_MIN = 0x80;
const NOTE_OFF_STATUS_MAX = 0x8f;

export type MidiNoteListener = (midiNote: number, velocity: number) => void;

export interface MidiInputInfo {
	id: string;
	name: string;
}

interface NativeMidiMessage {
	id: string;
	data: number[];
}

export class MidiService {
	private access: MIDIAccess | null = null;
	private nativeInputs: MidiInputInfo[] = [];
	private nativeUnlisten: UnlistenFn | null = null;
	private accessRequest: Promise<boolean> | null = null;
	private selectedInputId: string | null = null;
	private listeners = new Set<MidiNoteListener>();
	private boundHandler = (event: MIDIMessageEvent) => this.handleMessage(event.data);

	static isSupported(): boolean {
		return isTauri() || (typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator);
	}

	isSupported(): boolean {
		return MidiService.isSupported();
	}

	hasAccess(): boolean {
		return this.access !== null || this.nativeUnlisten !== null;
	}

	async requestAccess(): Promise<boolean> {
		this.accessRequest ??= this.openAccess().finally(() => {
			this.accessRequest = null;
		});
		return this.accessRequest;
	}

	private async openAccess(): Promise<boolean> {
		if (!MidiService.isSupported()) {
			return false;
		}
		try {
			if (isTauri()) {
				this.nativeInputs = await invoke<MidiInputInfo[]>('list_midi_inputs');
				this.nativeUnlisten ??= await listen<NativeMidiMessage>(
					'midi-note-message',
					({ payload }) => {
						if (payload.id === this.selectedInputId) this.handleMessage(payload.data);
					}
				);
				await this.selectNativeInput(this.selectedInputId);
				return true;
			}
			this.access = await navigator.requestMIDIAccess();
			this.attachSelectedInput();
			this.access.onstatechange = () => this.attachSelectedInput();
			return true;
		} catch {
			return false;
		}
	}

	getInputs(): MidiInputInfo[] {
		if (isTauri()) return this.nativeInputs;
		if (!this.access) return [];
		return Array.from(this.access.inputs.values()).map((input) => ({
			id: input.id,
			name: input.name || input.id || `MIDI Input ${input.id.slice(0, 8)}`
		}));
	}

	setSelectedInputId(id: string | null): void {
		this.selectedInputId = id;
		if (this.nativeUnlisten) {
			void this.selectNativeInput(id).catch((error) =>
				console.error('MIDI selection failed', error)
			);
			return;
		}
		this.attachSelectedInput();
	}

	getSelectedInputId(): string | null {
		return this.selectedInputId;
	}

	addNoteListener(listener: MidiNoteListener): () => void {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	}

	dispose(): void {
		if (this.nativeUnlisten) {
			this.nativeUnlisten();
			this.nativeUnlisten = null;
			this.nativeInputs = [];
			void this.selectNativeInput(null).catch((error) =>
				console.error('MIDI disconnect failed', error)
			);
		}
		this.detachAllInputs();
		if (this.access) {
			this.access.onstatechange = null;
		}
		this.access = null;
		this.selectedInputId = null;
		this.listeners.clear();
	}

	private selectNativeInput(id: string | null): Promise<void> {
		return invoke('select_midi_input', { id });
	}

	private attachSelectedInput(): void {
		this.detachAllInputs();
		if (!this.access || this.selectedInputId === null) return;
		const input = this.access.inputs.get(this.selectedInputId);
		if (input) {
			input.onmidimessage = this.boundHandler;
		}
	}

	private detachAllInputs(): void {
		if (!this.access) return;
		for (const input of this.access.inputs.values()) {
			input.onmidimessage = null;
		}
	}

	private handleMessage(data: ArrayLike<number> | null): void {
		if (!data || data.length < 3 || this.listeners.size === 0) return;
		const status = data[0];
		const midiNote = data[1];
		const velocity = data[2];
		const isNoteOn = status >= NOTE_ON_STATUS_MIN && status <= NOTE_ON_STATUS_MAX;
		const isNoteOff =
			(status >= NOTE_OFF_STATUS_MIN && status <= NOTE_OFF_STATUS_MAX) ||
			(isNoteOn && velocity === 0);
		if (!isNoteOn && !isNoteOff) return;
		const effectiveVelocity = isNoteOff ? 0 : velocity;
		for (const listener of this.listeners) {
			listener(midiNote, effectiveVelocity);
		}
	}
}

export const midiService = new MidiService();
