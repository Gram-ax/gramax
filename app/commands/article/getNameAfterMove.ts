import { NEW_CATALOG_NAME } from "@app/config/const";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import { seedAutoLfsProps } from "@core/GitLfs/logic/workspaceManagedLfs";
import { uniqueName } from "@core/utils/uniqueName";
import { resolveArticleUniqueNamePair } from "@ext/article/utils/resolveArticleUniqueNamePair";
import { Syntax } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/model/Syntax";
import { assertTemplatesMovable } from "@ext/templates/logic/templatesOnMove";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";
import assert from "assert";
import { Command } from "../../types/Command";
import { assertArticleMoveTargetReady } from "./moveTarget";

export interface GetNameAfterMoveProps {
	ctx: Context;
	articlePath: Path;
	sourceCatalogName: string;
	targetWorkspacePath: WorkspacePath;
	targetCatalogName: string;
	createNewCatalog: boolean;
}

export interface GetNameAfterMoveResult {
	originalName: string;
	originalTitle: string;
	resolvedName: string;
	resolvedTitle: string;
	createdCatalogName: string | null;
	idx: number;
	exists: boolean;
}

const getNameAfterMove: Command<GetNameAfterMoveProps, GetNameAfterMoveResult> = Command.create({
	path: "article/getNameAfterMove",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware(), new DesktopModeMiddleware()],

	async do({
		articlePath,
		targetWorkspacePath,
		targetCatalogName,
		sourceCatalogName,
		createNewCatalog,
	}: GetNameAfterMoveProps) {
		const { wm } = this._app;

		const current = wm.current();

		assert(current.path() === targetWorkspacePath, "not supported");

		const sourceCatalog = await current.getContextlessCatalog(sourceCatalogName);
		assert(sourceCatalog, `catalog not found: ${sourceCatalogName}`);

		const sourceItem = sourceCatalog.findItemByItemPath(articlePath);
		assert(sourceItem, `source article of catalog ${sourceCatalog.name} not found: ${articlePath.value}`);
		// Before a new catalog is created for it: a refusal must not leave an empty catalog behind.
		await assertTemplatesMovable(sourceCatalog, sourceItem);

		let targetCatalog: Catalog;

		if (createNewCatalog) {
			targetCatalog = await current.getFileStructure().createCatalog({
				url: uniqueName(NEW_CATALOG_NAME, Array.from(current.getAllCatalogs().keys())),
				syntax: Syntax.xml,
				lfs: await seedAutoLfsProps(current),
			});

			await current.addCatalog(targetCatalog);
		} else {
			await assertArticleMoveTargetReady(this._app, current, targetCatalogName);
			targetCatalog = await current.getContextlessCatalog(targetCatalogName);
		}

		assert(targetCatalog, `catalog not found: ${targetCatalogName}`);
		await assertTemplatesMovable(sourceCatalog, sourceItem, targetCatalog);

		const originalName = sourceItem.getFileName();
		const originalTitle = sourceItem.getTitle();

		const { name, title, idx, exists } = resolveArticleUniqueNamePair(targetCatalog.getRootCategory(), sourceItem);

		return {
			originalName,
			originalTitle,
			resolvedName: name,
			resolvedTitle: title,
			createdCatalogName: createNewCatalog ? targetCatalog.name : null,
			idx,
			exists,
		};
	},

	params(ctx, q): GetNameAfterMoveProps {
		const articlePath = new Path(q.articlePath);
		const targetWorkspacePath = q.targetWorkspacePath;
		const sourceCatalogName = q.sourceCatalogName;
		const targetCatalogName = q.targetCatalogName;
		const createNewCatalog = q.createNewCatalog === "true";

		return {
			ctx,
			articlePath,
			targetWorkspacePath,
			targetCatalogName,
			sourceCatalogName,
			createNewCatalog,
		};
	},
});

export default getNameAfterMove;
