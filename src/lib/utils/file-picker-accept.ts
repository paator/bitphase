import { isIos } from './ios';

export function filePickerAccept(extensions: string): string {
	return isIos() ? '' : extensions;
}
