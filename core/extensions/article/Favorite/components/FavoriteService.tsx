import type { PageProps } from "@components/Pages/models/Pages";
import type ContextService from "@core-ui/ContextServices/ContextService";
import Workspace from "@core-ui/ContextServices/Workspace";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import FavoriteProvider from "@ext/article/Favorite/logic/FavoriteProvider";
import type { FavoriteArticle, FavoriteCatalog } from "@ext/article/Favorite/models/types";
import { createContext, useContext, useLayoutEffect, useMemo, useState } from "react";

export type FavoriteServiceType = {
	catalogs: FavoriteCatalog[];
	articles: FavoriteArticle[];
};

export const FavoriteServiceContext = createContext<FavoriteServiceType>({
	catalogs: [],
	articles: [],
});

class FavoriteService implements ContextService {
	private _setFavoriteArticles: (favoriteArticles: FavoriteArticle[]) => void = () => {};
	private _setFavoriteCatalogs: (favoriteCatalogs: FavoriteCatalog[]) => void = () => {};

	Init({ children, pageProps }: { children: JSX.Element; pageProps?: PageProps }): JSX.Element {
		const [articles, setArticles] = useState<FavoriteArticle[]>([]);
		const [catalogs, setCatalogs] = useState<FavoriteCatalog[]>([]);

		const { isStatic, isStaticCli } = usePlatform();
		const workspace = Workspace.current();

		const setAndUpdateFavoriteArticles = (favoriteArticles: FavoriteArticle[]) => {
			setArticles(favoriteArticles);
			const provider = new FavoriteProvider(workspace.path);
			const catalogName = pageProps?.page === "article" ? pageProps.data.catalogProps.name : "";
			provider.setFavoriteArticlePaths(catalogName, favoriteArticles);
		};

		const setAndUpdateFavoriteCatalogs = (favoriteCatalogs: FavoriteCatalog[]) => {
			setCatalogs(favoriteCatalogs);
			const provider = new FavoriteProvider(workspace.path);
			provider.setFavoriteCatalogNames(favoriteCatalogs);
		};

		this._setFavoriteArticles = setAndUpdateFavoriteArticles;
		this._setFavoriteCatalogs = setAndUpdateFavoriteCatalogs;

		useLayoutEffect(() => {
			if (isStatic || isStaticCli || !workspace) return;
			const favoriteProvider = new FavoriteProvider(workspace.path);
			const favoriteCatalogNames = favoriteProvider.getFavoriteCatalogNames();

			setCatalogs(favoriteCatalogNames);
		}, [workspace?.path]);

		const value = useMemo(() => ({ articles, catalogs }), [articles, catalogs]);
		return <FavoriteServiceContext.Provider value={value}>{children}</FavoriteServiceContext.Provider>;
	}

	get value(): FavoriteServiceType {
		return useContext(FavoriteServiceContext);
	}

	fetchFavoriteArticles(workspacePath: string, catalogName: string) {
		const favoriteProvider = new FavoriteProvider(workspacePath);
		const favoriteArticles = favoriteProvider.getFavoriteArticlePaths(catalogName);
		this.setArticles(favoriteArticles);
	}

	setArticles(articles: FavoriteArticle[]) {
		this._setFavoriteArticles(articles);
	}

	setCatalogs(catalogs: FavoriteCatalog[]) {
		this._setFavoriteCatalogs(catalogs);
	}
}

export default new FavoriteService();
