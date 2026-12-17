import { DESKTOP_CALLBACK_URL } from "@core/Api/desktopCallbackUrl";

export const getAcquiringReturnUrl = (isTauri: boolean): string =>
	isTauri ? DESKTOP_CALLBACK_URL : window.location.href;
