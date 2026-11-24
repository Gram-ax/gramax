import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import type { CatalogRepositoryNameQuery } from "@ext/enterprise/EnterpriseApi";
import type { CatalogRepositoryNameResponse } from "@ext/enterpriseCommon/logic/Catalog/InitNewCatalogResult";
import { resolveGesRepositoryName } from "@ext/enterpriseCommon/logic/Catalog/resolveGesRepositoryName";
import assert from "assert";
import { Command } from "../../types/Command";

const getCatalogRepositoryName: Command<
	{ ctx: Context; oldCatalogName: string; query: CatalogRepositoryNameQuery },
	CatalogRepositoryNameResponse
> = Command.create({
	path: "enterprise/getCatalogRepositoryName",

	kind: ResponseKind.json,

	async do({ ctx, oldCatalogName, query }) {
		if (!oldCatalogName) throw new Error("oldCatalogName is required");

		return resolveGesRepositoryName(this._app, ctx, oldCatalogName, query);
	},

	params(ctx, q) {
		const catalogTitle = decodeURIComponent(q.catalogTitle ?? "").trim();
		const repositoryName = decodeURIComponent(q.repositoryName ?? "").trim();
		const group = decodeURIComponent(q.group ?? "").trim() || undefined;
		assert(!catalogTitle !== !repositoryName, "exactly one of catalogTitle and repositoryName is required");

		return {
			ctx,
			oldCatalogName: decodeURIComponent(q.oldCatalogName ?? "").trim(),
			query: catalogTitle ? { catalogTitle, group } : { repositoryName, group },
		};
	},
});

export default getCatalogRepositoryName;
