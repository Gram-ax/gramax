import { DESKTOP_CALLBACK_URL } from "@core/Api/desktopCallbackUrl";
import { parseLocalReturnUrl } from "@core/Api/parseLocalReturnUrl";

// GES appends oneTimeCode and from to redirect as text and rejects double-encoded redirect paths.
// Keep redirect free of query and hash; encode the full path twice in from so it returns as one value.
const getWebReturn = () => {
	if (typeof window === "undefined") return { redirect: "", from: "" };
	const { origin, pathname, search, hash } = new URL(window.location.href);
	return { redirect: `${origin}${pathname}`, from: encodeURIComponent(`${pathname}${search}${hash}`) };
};

export const getGesSignInReturnPath = (href: string) => {
	const url = new URL(href);
	const from = url.searchParams.get("from");
	const target = from && parseLocalReturnUrl(from, url.origin);
	if (target && target.pathname === url.pathname) return `${target.pathname}${target.search}${target.hash}`;
	return url.pathname;
};

export const getGesSignInUrl = (gesUrl: string, isWeb: boolean) => {
	const { redirect, from } = isWeb ? getWebReturn() : { redirect: DESKTOP_CALLBACK_URL, from: DESKTOP_CALLBACK_URL };
	return `${gesUrl}/sso/login?redirect=${encodeURIComponent(redirect)}&from=${encodeURIComponent(from)}`;
};
