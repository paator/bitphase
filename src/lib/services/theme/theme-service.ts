import type { Theme, ThemeColors } from '../../types/theme';
import { BUILTIN_THEMES } from '../../config/themes';
import { CSS_VAR_MAP } from '../../config/theme-colors';
import { isDarkColor } from '../../utils/colors';

function mergeThemeColors(colors: ThemeColors): ThemeColors {
	return { ...BUILTIN_THEMES[0].colors, ...colors };
}

export { mergeThemeColors };

export class ThemeService {
	private colorChangeListeners: Set<() => void> = new Set();

	applyTheme(theme: Theme | null): void {
		if (!theme) return;

		this.applyColors(mergeThemeColors(theme.colors));
	}

	applyPreviewColors(colors: ThemeColors | null): void {
		if (!colors) {
			return;
		}

		this.applyColors(mergeThemeColors(colors));
	}

	private applyColors(colors: ThemeColors): void {
		const root = document.documentElement;

		for (const [key, cssVar] of Object.entries(CSS_VAR_MAP)) {
			const colorKey = key as keyof ThemeColors;
			root.style.setProperty(cssVar, colors[colorKey]);
		}

		// Native scrollbars and form controls default to light unless told otherwise.
		root.style.colorScheme = isDarkColor(colors.appBackground) ? 'dark' : 'light';

		this.notifyColorChange();
	}

	onColorChange(callback: () => void): () => void {
		this.colorChangeListeners.add(callback);
		return () => {
			this.colorChangeListeners.delete(callback);
		};
	}

	private notifyColorChange(): void {
		this.colorChangeListeners.forEach((callback) => callback());
	}
}

export const themeService = new ThemeService();
