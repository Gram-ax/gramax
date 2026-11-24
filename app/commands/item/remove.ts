import { CATEGORY_ROOT_FILENAME } from "@app/config/const";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import { assertItemChangeable } from "@core/FileStructue/Catalog/CatalogBehavior";
import { deleteItemWithFiles, type MovedFile } from "@core/Resource/itemFiles";
import itemFilesDeps from "@core/Resource/itemFilesDeps";
import { Command } from "../../types/Command";

const affectsPath = (removedPath: Path, currentPath: Path): boolean => {
	const removedDir =
		removedPath.nameWithExtension === CATEGORY_ROOT_FILENAME
			? removedPath.parentDirectoryPath.value
			: removedPath.value;
	return removedPath.compare(currentPath) || (removedDir && currentPath.value.startsWith(`${removedDir}/`));
};

const remove: Command<
	{ ctx: Context; catalogName: string; paths: Path[]; currentArticlePath: Path },
	{ redirectPath: string | null; movedFiles: MovedFile[] }
> = Command.create({
	path: "item/remove",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware(), new DesktopModeMiddleware(), new ReloadConfirmMiddleware()],

	async do({ ctx, catalogName, paths, currentArticlePath }) {
		const catalog = await this._app.wm.current().getCatalog(catalogName, ctx);
		const uniquePaths = [...new Map(paths.map((path) => [path.value, path])).values()];
		const topmostPaths = uniquePaths.filter(
			(path) => !uniquePaths.some((candidate) => candidate !== path && affectsPath(candidate, path)),
		);
		for (const path of topmostPaths) assertItemChangeable(catalog, catalog.findItemByItemPath(path));

		const pathAffectingCurrent = topmostPaths.find((path) => affectsPath(path, currentArticlePath));
		// Set only when the removal takes the open article with it: the client opens that item right away, and
		// refreshes the page when the open article survives, so "article not found" is never drawn in between.
		const redirectPath = await (async () => {
			if (!pathAffectingCurrent) return null;

			const removedItems = new Set(topmostPaths.map((path) => catalog.findItemByItemPath(path)));
			const removedItem = catalog.findItemByItemPath(pathAffectingCurrent);
			const siblings = catalog.getCategoryItems(removedItem.parent);
			const index = siblings.indexOf(removedItem);
			const target = siblings
				.slice(0, index)
				.reverse()
				.find((item) => !removedItems.has(item));
			return await catalog.getPathname(target ?? removedItem.parent);
		})();

		const deps = itemFilesDeps(this._app, ctx, catalog);
		const movedFiles: MovedFile[] = [];
		for (const path of topmostPaths) {
			const others = topmostPaths.filter((other) => other !== path);
			movedFiles.push(...(await deleteItemWithFiles(deps, path, others)));
		}
		return { redirectPath, movedFiles };
	},

	params(ctx, q, body: { articlePaths?: string[] } | undefined) {
		const catalogName = q.catalogName;
		const paths = (body?.articlePaths ?? [q.articlePath]).map((path) => new Path(path));
		const currentArticlePath = new Path(q.currentArticlePath);
		return { ctx, catalogName, paths, currentArticlePath };
	},
});

export default remove;
