import { isIos } from './ios';

/** The iOS file picker can block files whose extension it does not know, so it gets no filter. */
export function filePickerAccept(extensions: string): string {
	return isIos() ? '' : extensions;
}
