import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import { planItemFiles } from "@core/Resource/itemFiles";
import itemFilesDeps from "@core/Resource/itemFilesDeps";
import { Command } from "../../types/Command";

const checkFiles: Command<
	{ ctx: Context; catalogName: string; path: Path },
	{ unreadable: string[]; isSection: boolean }
> = Command.create({
	path: "item/checkFiles",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware(), new DesktopModeMiddleware()],

	async do({ ctx, catalogName, path }) {
		const catalog = await this._app.wm.current().getCatalog(catalogName, ctx);
		if (!catalog) return { unreadable: [], isSection: false };

		const plan = await planItemFiles(itemFilesDeps(this._app, ctx, catalog), path);
		return { unreadable: plan?.unreadable.map((article) => article.getTitle()) ?? [], isSection: !!plan?.section };
	},

	params(ctx, q) {
		return { ctx, catalogName: q.catalogName, path: new Path(q.articlePath) };
	},
});

export default checkFiles;
