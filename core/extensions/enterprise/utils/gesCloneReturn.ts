import type { CatalogLink } from "@ext/navigation/NavigationLinks";

// The URL belongs to this sign-in tab. It bridges the first read of Home, before a card can watch its clone.
let pending: { catalogName: string; returnPath: string } | undefined;

export const rememberGesCloneReturn = (catalogName: string, returnPath: string) => {
	pending = { catalogName, returnPath };
};

export const takeGesCloneReturn = (catalogs?: readonly Pick<CatalogLink, "name" | "status">[]): string | undefined => {
	const target = pending;
	pending = undefined;
	if (target && catalogs?.some(({ name, status }) => name === target.catalogName && status === "ready"))
		return target.returnPath;
};
