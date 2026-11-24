// A browser drops tabs and line breaks from a URL, so "/\t/evil.example" is "//evil.example" for it.
// biome-ignore lint/suspicious/noControlCharactersInRegex: that is exactly what is rejected
const HAS_CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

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

	const value = decodeOnce(first);
	if (HAS_CONTROL_CHARACTERS.test(value)) return home;
	if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return home;

	// A header carries ASCII only: `URL` percent-encodes the rest, keeps the `%XX` already there and folds `..`.
	const url = new URL(value, "http://portal");
	const path = url.pathname + url.search;
	// Folding `..` can leave a leading `//`: "/..//evil.example" is "//evil.example".
	if (path.startsWith("//")) return home;

	return isInsideBasePath(path, basePath) ? path : `${basePath}${path}`;
};
