export const OPEN_FRAGMENT_QUERY = "openFragment";

export const openFragmentHref = (pathname: string, id: string): string =>
	`${pathname}?${OPEN_FRAGMENT_QUERY}=${encodeURIComponent(id)}`;

export const parseOpenFragmentHref = (href: string): { pathname: string; id: string } | null => {
	const [pathname, search = ""] = href.split("#")[0].split("?");
	if (!pathname.startsWith("/") || pathname.startsWith("//")) return null;
	const id = new URLSearchParams(search).get(OPEN_FRAGMENT_QUERY);
	return id ? { pathname, id } : null;
};
