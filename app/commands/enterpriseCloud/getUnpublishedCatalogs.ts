import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import { releasePull, tryAcquirePull } from "@core/AutoPull/PullDebounce";
import type Context from "@core/Context/Context";
import type BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import isCatalogListed from "@core/FileStructue/Catalog/isCatalogListed";
import type { UnpublishedCatalog, UnpublishedCatalogReason } from "@ext/enterprise-cloud/types/UnpublishedCatalog";
import { Command } from "../../types/Command";

const getUnpublishedReason = async (catalog: BaseCatalog): Promise<UnpublishedCatalogReason | null> => {
	const storage = catalog.repo.storage;
	if (!storage) return "local";

	// A pull or a reload holds the catalog's folder, and any git call there breaks its clone.
	if (!tryAcquirePull(catalog.name)) return "unchecked";

	try {
		await storage.updateSyncCount();
		const { changed, push } = await storage.getSyncCount();
		return changed > 0 || push > 0 ? "changes" : null;
	} catch {
		return "unchecked";
	} finally {
		releasePull(catalog.name);
	}
};

const getUnpublishedCatalogs: Command<{ ctx: Context }, UnpublishedCatalog[]> = Command.create({
	path: "enterpriseCloud/getUnpublishedCatalogs",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware(), new DesktopModeMiddleware()],

	async do() {
		const catalogs = Array.from(this._app.wm.current().getAllCatalogs().values()).filter(
			(catalog) => isCatalogListed(catalog) && !catalog.props.isCloning,
		);

		const found = await catalogs.mapAsync(async (catalog): Promise<UnpublishedCatalog | null> => {
			const reason = await getUnpublishedReason(catalog);
			return reason && { name: catalog.name, title: catalog.props.title ?? catalog.name, reason };
		}, 2);

		return found.filter(Boolean).sort((a, b) => a.title.localeCompare(b.title));
	},

	params(ctx) {
		return { ctx };
	},
});

export default getUnpublishedCatalogs;
