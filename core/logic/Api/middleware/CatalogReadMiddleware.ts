import { isServerMode } from "@app/resolveModule/env";
import type Application from "@app/types/Application";
import type Query from "@core/Api/Query";
import type Context from "@core/Context/Context";
import BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import t from "@ext/localization/locale/translate";
import SecurityRules from "@ext/security/logic/SecurityRules";
import type ApiRequest from "../ApiRequest";
import type ApiResponse from "../ApiResponse";
import { apiUtils } from "../apiUtils";
import Middleware from "./Middleware";
import { parseBody } from "./utils";

/** Query and body keys through which a command names a catalog it works on. */
export const CATALOG_PARAMS = [
	"catalogName",
	"currentCatalogName",
	"oldCatalogName",
	"repositoryName",
	"sourceCatalogName",
	"targetCatalogName",
	"targetCatalog",
] as const;

const decoded = (value: string) => {
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
};

/** The catalog names a command may read out of one value: as sent, decoded and trimmed, each cut at the first `/`. */
const catalogNamesIn = (value: string): string[] =>
	[value, decoded(value).trim()]
		.flatMap((name) => [name, name.split("/")[0]])
		.map((name) => BaseCatalog.parseName(name).name);

export const namedCatalogs = (app: Application, req: ApiRequest): BaseCatalog[] => {
	const body = parseBody(req.body);
	const fromBody = (key: string) =>
		body && typeof body === "object" ? (body as Record<string, unknown>)[key] : undefined;
	const names = CATALOG_PARAMS.flatMap((key) => [req.query?.[key], fromBody(key)])
		.flat()
		.filter((value): value is string => typeof value === "string" && !!value)
		.flatMap(catalogNamesIn);
	if (!names.length) return [];

	const entries = app.wm.maybeCurrent()?.getAllCatalogs();
	if (!entries) return [];
	return names.map((name) => entries.get(name)).filter((catalog) => !!catalog);
};

/** A command's own way in for a request that names catalogs its user may not read: `unreadable` lists them. */
export type CatalogReadAlternative = (
	app: Application,
	ctx: Context,
	req: ApiRequest,
	unreadable: BaseCatalog[],
) => Promise<boolean>;

/**
 * Refuses a request that names a catalog its user may not read, unless the command's `alternative` lets it in.
 * Every command runs it last, just before `do`, so a command can only be more strict than this, never forget it.
 */
export class CatalogReadMiddleware extends Middleware {
	constructor(private readonly _alternative?: CatalogReadAlternative) {
		super();
	}

	async Process(req: ApiRequest, res: ApiResponse): Promise<void> {
		if (!isServerMode()) return this._next.Process(req, res);

		const catalogs = namedCatalogs(this._app, req);
		if (!catalogs.length) return this._next.Process(req, res);

		const ctx = await this._app.contextFactory.fromNode({ req, res, query: req.query as Query });
		const unreadable = catalogs.filter(
			(catalog) => !SecurityRules.canReadCatalog(ctx.user, catalog.perms, catalog.name),
		);
		if (!unreadable.length) return this._next.Process(req, res);
		if (this._alternative && (await this._alternative(this._app, ctx, req, unreadable)))
			return this._next.Process(req, res);

		return this._refuse(res, ctx);
	}

	private _refuse(res: ApiResponse, ctx: Context) {
		if (!ctx.user.isLogged) return apiUtils.sendRefusal(res, t("app.error.sign-in-required", ctx.ui), 401);
		return apiUtils.sendRefusal(res, t("app.error.no-permission", ctx.ui), 403);
	}
}
