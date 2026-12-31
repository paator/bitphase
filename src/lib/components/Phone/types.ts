import type { SongSession } from '../../services/song-session/song-session.svelte';
import type PatternEditor from '../Song/PatternEditor.svelte';

export type PhoneScreenId = 'pattern' | 'instruments' | 'tables' | 'details';

export interface PhoneScreenProps {
	session: SongSession;
	patternEditor?: PatternEditor | null;
	showsPlayer: boolean;
	ontoggleplayer: () => void;
	onaction: (data: { action: string }) => Promise<void>;
}
