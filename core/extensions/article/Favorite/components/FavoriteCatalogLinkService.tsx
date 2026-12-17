import type ContextService from "@core-ui/ContextServices/ContextService";
import FavoriteService from "@ext/article/Favorite/components/FavoriteService";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { createContext, useContext, useMemo } from "react";

export const GroupsServiceContext = createContext<CatalogLink[]>([]);

class FavoriteCatalogLinkService implements ContextService {
	Init({ children, value }: { children: JSX.Element; value: CatalogLink[] }): JSX.Element {
		const { catalogs } = FavoriteService.value;
		const favoriteCatalogLinks = useMemo(() => {
			if (catalogs.length === 0) return [];
			const linksByName = new Map(value.map((link) => [link.name, link]));
			return Array.from(new Set(catalogs)).flatMap((name) => {
				const link = linksByName.get(name);
				return link ? [{ ...link, isFavorite: true }] : [];
			});
		}, [catalogs, value]);

		return <GroupsServiceContext.Provider value={favoriteCatalogLinks}>{children}</GroupsServiceContext.Provider>;
	}

	get value(): CatalogLink[] {
		return useContext(GroupsServiceContext);
	}
}

export default new FavoriteCatalogLinkService();
