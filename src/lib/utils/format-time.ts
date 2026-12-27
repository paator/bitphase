export function formatTime(seconds: number): string {
	const minutes = Math.floor(seconds / 60);
	const rest = Math.floor(seconds % 60);
	return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}
