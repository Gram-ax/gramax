// Browsers strip some control characters when parsing URLs.
// biome-ignore lint/suspicious/noControlCharactersInRegex: reject characters browsers strip from URLs
const HAS_CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

export const parseLocalReturnUrl = (path: string, origin: string): URL | null => {
	if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\") || HAS_CONTROL_CHARACTERS.test(path))
		return null;

	const url = new URL(path, origin);
	// Dot segments can leave a leading double slash in the pathname.
	return url.pathname.startsWith("//") ? null : url;
};
