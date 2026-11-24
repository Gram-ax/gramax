import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import { parseWith } from "@core/Resource/fileReferrers";
import type { ItemFilesDeps } from "@core/Resource/itemFiles";

const itemFilesDeps = (app: Application, ctx: Context, catalog: ContextualCatalog): ItemFilesDeps => ({
	catalog,
	workspace: app.wm.current(),
	trash: app.appTrash,
	updater: app.resourceUpdaterFactory.withContext(ctx)(catalog),
	parse: parseWith(app, ctx, catalog),
});

export default itemFilesDeps;
