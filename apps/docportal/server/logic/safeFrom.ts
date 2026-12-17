import { parseLocalReturnUrl } from "@core/Api/parseLocalReturnUrl";

const isInsideBasePath = (path: string, basePath: string) =>
	!basePath || path === basePath || path.startsWith(`${basePath}/`) || path.startsWith(`${basePath}?`);

// `ApiUrlCreator.getAuthUrl` encodes `from` and `Url.toString()` encodes it once more, so the address of a page
// arrives as "%2Fdocs%2Fa". A path of the portal starts with a slash, which is how the two are told apart.
const decodeOnce = (value: string) => {
	if (value.startsWith("/")) return value;
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
};

/**
 * Where to send a reader after sign-in or sign-out. Only a path of this portal is ever returned: `from` comes from
 * the query string, so a value with a scheme, a host or a protocol-relative `//` would be an open redirect.
 */
export const toSafeFrom = (from: unknown, basePath: string): string => {
	const home = `${basePath}/`;
	const first = Array.isArray(from) ? from[0] : from;
	if (typeof first !== "string" || !first) return home;

	const url = parseLocalReturnUrl(decodeOnce(first), "http://portal");
	if (!url) return home;
	const path = url.pathname + url.search;

	return isInsideBasePath(path, basePath) ? path : `${basePath}${path}`;
};
