import type Application from "@app/types/Application";
import getAvailableCatalogsServer from "@app/utils/getAvailableCatalogsServer";
import type Context from "@core/Context/Context";
import type BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import { isCatalogTitleTaken, normalizeCatalogTitle } from "@core/FileStructue/Catalog/catalogTitle";
import { catalogResourceId } from "@ext/enterprise/notifications/logic/catalogResourceId";
import { getCachedAvailableCatalogs, writeAvailableCatalogs } from "@ext/enterprise/utils/availableCatalogsCache";

const getLocalCatalogRepos = async (catalogs: Iterable<BaseCatalog>): Promise<string[]> => {
	const repos = await Promise.all(
		Array.from(catalogs, (catalog) => (catalog.repo?.storage ? catalogResourceId(catalog) : null)),
	);
	return repos.filter((repo): repo is string => Boolean(repo));
};

const isWorkspaceCatalogTitleTaken = async (
	app: Application,
	ctx: Context,
	catalogName: string,
	title: string,
	refresh = false,
): Promise<boolean | undefined> => {
	const normalized = normalizeCatalogTitle(title);
	if (!normalized) return false;
	const local = app.wm.current().getAllCatalogs();
	if (isCatalogTitleTaken(local.values(), catalogName, title)) return true;

	const target = await getAvailableCatalogsServer(app, ctx);
	if (!target) return false;
	const { server, account } = target;

	const excludeRepos = await getLocalCatalogRepos(local.values());
	const checked = await server.checkTitle(title, excludeRepos).catch(() => undefined);
	if (!checked) return undefined;
	if ("taken" in checked) return checked.taken;

	// Fallback for older GES versions that do not expose `/catalogs/check-title`.
	let available = getCachedAvailableCatalogs(server.url, account);
	if (refresh || !available) {
		const fresh = await server.list().catch(() => undefined);
		if (fresh) {
			available = fresh;
			writeAvailableCatalogs(server.url, account, fresh);
		}
	}
	// As on the homepage, an already downloaded catalog uses its local title.
	return available?.some(
		({ name, title }) => !local.has(name) && normalizeCatalogTitle(title || name) === normalized,
	);
};

export default isWorkspaceCatalogTitleTaken;
