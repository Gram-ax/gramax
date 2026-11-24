import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { SilentMiddleware } from "@core/Api/middleware/SilentMiddleware";
import { withoutPulls } from "@core/AutoPull/PullDebounce";
import type Context from "@core/Context/Context";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import { Command } from "../../types/Command";

const haveToPull: Command<{ ctx: Context; shouldFetch: boolean; catalogName: string }, boolean> = Command.create({
	path: "storage/haveToPull",

	kind: ResponseKind.json,

	middlewares: [new SilentMiddleware(), new AuthorizeMiddleware()],

	async do({ ctx, shouldFetch, catalogName }) {
		const { wm, rp } = this._app;
		const workspace = wm.current();

		const catalog = await workspace.getContextlessCatalog(catalogName);
		const storage = catalog?.repo.storage;
		if (!storage || catalog.repo.isBare) return false;
		// A pull, a reload or a removal holds the catalog's folder: a fetch now would write into what it deletes and clones.
		// The answer is wanted once, when the catalog opens, so it waits for the folder instead of saying "nothing to pull":
		// the opening fetch and the auto-pull take the same slot, and a false here would drop the sync question for good.
		return withoutPulls(catalog.name, async () => {
			const data = rp.getSourceData(ctx, await storage.getSourceName());
			return catalog.repo.isShouldSync({
				data,
				shouldFetch,
				onFetch: () => addEvent("fetched", Level.Full, { catalogName }),
			});
		});
	},

	params(ctx, q) {
		return { ctx, catalogName: q.catalogName, shouldFetch: q.shouldFetch === "true" };
	},
});

export default haveToPull;
