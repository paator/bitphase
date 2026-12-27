import type { SongSession } from '../../services/song-session/song-session.svelte';
import type PatternEditor from '../Song/PatternEditor.svelte';

export type PhoneScreenId = 'pattern' | 'instruments' | 'tables' | 'details';

export interface PhoneScreenProps {
	session: SongSession;
	/** Set by the screen that shows the pattern editor, for the actions that need it. */
	patternEditor?: PatternEditor | null;
	/** Whether the player is open, which leaves less room for the screen. */
	showsPlayer: boolean;
	ontoggleplayer: () => void;
	/** Runs the same actions as the desktop menu. */
	onaction: (data: { action: string }) => Promise<void>;
}
