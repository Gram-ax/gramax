import { getExecutingEnvironment } from "@app/resolveModule/env";
import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import { pullLfsResourceIfPointer } from "@core/GitLfs/logic/pullLfsResourceIfPointer";
import HashResourceByPathManager from "@core/Hash/HashItems/HashResourceByPathManager";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import { isVideoPath } from "@ext/markdown/elements/video/logic/videoFormats";
import SecurityRules from "@ext/security/logic/SecurityRules";

/**
 * No article stands behind the file, so a portal hands it only to a reader of the whole catalog, and only from inside
 * the catalog and outside the folders the catalog keeps for itself (`.git`, `.gramax`).
 */
const servesToReader = (catalog: ContextualCatalog, ctx: Context, fullResourcePath: Path) => {
	if (getExecutingEnvironment() !== "docportal") return true;
	if (!SecurityRules.canReadCatalog(ctx.user, catalog.perms, catalog.name)) return false;
	const inside = catalog.basePath.subDirectory(catalog.basePath.join(fullResourcePath));
	return !!inside?.value && !inside.value.split("/").some((part) => part.startsWith("."));
};

const get: Command<
	{
		fullResourcePath: Path;
		ctx: Context;
		catalogName: string;
		mimeType: MimeTypes;
	},
	{ mime: MimeTypes; hashItem: HashResourceByPathManager } | undefined
> = Command.create({
	path: "article/resource/getByPath",

	kind: ResponseKind.blob,

	async do({ fullResourcePath, mimeType, catalogName, ctx }) {
		const { rp, wm } = this._app;
		const workspace = wm.current();

		const mime = mimeType ?? MimeTypes?.[fullResourcePath.extension] ?? `application/${fullResourcePath.extension}`;
		const catalog = await workspace.getCatalog(catalogName, ctx);
		if (!catalog) {
			addEvent("no-catalog", Level.Internal, { catalogName });
			return;
		}
		if (!servesToReader(catalog, ctx, fullResourcePath)) {
			addEvent("resource-not-served", Level.Internal, { catalogName, path: fullResourcePath.value });
			return;
		}

		// As in `article/resource/get`: a portal serves videos by byte ranges, and this read would pull and hold one whole.
		if (this._app.portalMedia && isVideoPath(fullResourcePath)) {
			addEvent("video-refused", Level.Internal, { catalogName, path: fullResourcePath.value });
			return;
		}

		const fp = workspace.getFileStructure().fp;

		// This read path bypasses ResourceManager, so the lazy LFS loader never fires — pull the pointer
		// ourselves before HashResourceByPathManager reads the real content.
		await pullLfsResourceIfPointer({ fp, catalog, absolutePath: catalog.basePath.join(fullResourcePath), ctx, rp });

		const hashItem = new HashResourceByPathManager(fullResourcePath, fp, catalog.basePath);

		return { hashItem, mime };
	},

	params(ctx, q) {
		const fullResourcePath = new Path(q.fullResourcePath);
		const mimeType = q.mimeType as MimeTypes;
		const catalogName = q.catalogName;
		return { ctx, fullResourcePath, mimeType, catalogName };
	},
});

export default get;
