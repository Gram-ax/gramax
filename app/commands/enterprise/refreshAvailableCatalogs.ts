import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import getAvailableCatalogsServer from "@app/utils/getAvailableCatalogsServer";
import type Context from "@core/Context/Context";
import type { RefreshAvailableCatalogsResult } from "@ext/enterprise/types/AvailableCatalog";
import { writeAvailableCatalogs } from "@ext/enterprise/utils/availableCatalogsCache";
import { addEvent, Level } from "@ext/loggers/opentelemetry";

const refreshAvailableCatalogs: Command<{ ctx: Context }, RefreshAvailableCatalogsResult> = Command.create({
	path: "enterprise/refreshAvailableCatalogs",

	kind: ResponseKind.json,

	async do({ ctx }) {
		const target = await getAvailableCatalogsServer(this._app, ctx);
		if (!target) return { status: "ok", changed: false };

		try {
			const catalogs = await target.server.list();
			return { status: "ok", changed: writeAvailableCatalogs(target.server.url, target.account, catalogs) };
		} catch (e) {
			addEvent("failed", Level.Important, { error: e instanceof Error ? e.message : String(e) });
			return { status: "error", changed: false };
		}
	},

	params(ctx) {
		return { ctx };
	},
});

export default refreshAvailableCatalogs;
