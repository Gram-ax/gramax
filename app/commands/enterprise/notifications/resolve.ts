import { isServerMode } from "@app/resolveModule/env";
import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import { logicalArticlePath } from "@core/FileStructue/backend/scanExcludes";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { loadItemAtItemPath } from "@ext/articleProvider/logic/itemAtItemPath";
import type { NotificationTarget } from "@ext/enterprise/notifications/center/types";
import { catalogResourceId } from "@ext/enterprise/notifications/logic/catalogResourceId";
import { findNotificationArticle } from "@ext/enterprise/notifications/logic/findNotificationArticle";
import RuleProvider from "@ext/rules/RuleProvider";
import SecurityRules from "@ext/security/logic/SecurityRules";
import { addScopeToPath } from "@ext/versioning/addScopeToPath";

const missingArticle = async (catalog: ReadonlyCatalog, path: Path): Promise<NotificationTarget> => {
	const root = catalog.getRootCategory();
	const relative = root.folderPath.subDirectory(catalog.getItemRefPath(path))?.value ?? path.value;
	const logicPath = Path.join(root.logicPath, logicalArticlePath(relative));
	const pathname = await catalog.getPathname({ logicPath });
	return { kind: "notFound", pathname: `${pathname}?exactArticle=true` };
};

const resolve: Command<
	{ ctx: Context; resourceId: string; path?: string; branch?: string; published?: string; scope?: "catalog" },
	NotificationTarget
> = Command.create({
	path: "enterprise/notifications/resolve",

	kind: ResponseKind.json,

	async do({ ctx, resourceId, path, branch, published, scope }) {
		const catalogName = resourceId.split("/").pop();
		const found = await this._app.wm.current().getCatalog(catalogName, ctx);
		// A namesake from another group is not this catalog. A portal has nothing to load: what it lacks is closed.
		let catalog = found && (await catalogResourceId(found)) === resourceId ? found : null;
		if (!catalog) return isServerMode() ? { kind: "noAccess" } : { kind: "catalogNotLoaded", catalogName };
		if (!SecurityRules.canReadCatalog(ctx.user, catalog.perms, catalog.name)) return { kind: "noAccess" };
		if (scope === "catalog") {
			if (isServerMode() && catalog.props.hidden) return { kind: "noAccess" };
			return { kind: "catalog", pathname: await catalog.getPathname(undefined) };
		}
		if (!path) return { kind: "noAccess" };
		if (!isServerMode() && published && /^[0-9a-f]{40}$/.test(published)) {
			const scope = { commit: published };
			const articlePath = new Path(path);
			try {
				const fs = this._app.wm.current().getFileStructure();
				await this._commands.storage.fetchCmd.do({ ctx, catalogName });
				if (branch) {
					const git = catalog.repo.gvc;
					const head = (await git.getCommitHash(`origin/${branch}`)).toString();
					if (head !== published) {
						const latest = await catalog.repo.scopedCatalogs.getScopedCatalog(catalog.basePath, fs, {
							commit: head,
						});
						await latest.load();
						if (!findNotificationArticle(latest, path)) return missingArticle(latest, articlePath);
					}
				}
				const scoped = await catalog.repo.scopedCatalogs.getScopedCatalog(catalog.basePath, fs, scope);
				await scoped.load();
				const article = await loadItemAtItemPath<Article>(scoped, scoped.getItemRefPath(articlePath));
				if (article) return { kind: "article", pathname: await scoped.getPathname(article) };
			} catch {
				// If the commit is unavailable locally, resolve the article in the delivery branch below.
			}
		}
		if (branch) {
			const currentBranch = await catalog.repo.gvc?.getCurrentBranchName(false);
			if (branch !== currentBranch) {
				if (!isServerMode()) {
					return {
						kind: "checkout",
						catalogName,
						branch,
						currentBranch,
						articlePath: catalog.getItemRefPath(new Path(path)).value,
					};
				}
				if (!catalog.props.resolvedVersions?.some((version) => version.name === branch))
					return { kind: "noAccess" };
				catalog = await this._app.wm.current().getCatalog(addScopeToPath(catalogName, branch), ctx);
				if (
					catalog?.props.resolvedVersion?.name !== branch ||
					!SecurityRules.canReadCatalog(ctx.user, catalog.perms, catalog.name)
				)
					return { kind: "noAccess" };
			}
		}

		if (isServerMode() && catalog.props.hidden) return { kind: "noAccess" };
		const article = findNotificationArticle(catalog, path);
		if (!article) return missingArticle(catalog, new Path(path));
		if (isServerMode()) {
			const locale =
				catalog.props.language &&
				article.logicPath.slice(catalog.getRootCategory().logicPath.length + 1).split("/")[0];
			const contentLanguage =
				catalog.props.supportedLanguages?.find((lang) => lang === locale) ?? catalog.props.language;
			const filters = new RuleProvider({ user: ctx.user, contentLanguage }).getItemFilters();
			for (let item = article; item; item = item.parent) {
				if (!filters.every((filter) => filter(item, catalog))) return { kind: "noAccess" };
			}
		}
		return { kind: "article", pathname: await catalog.getPathname(article) };
	},

	params(ctx, q) {
		return {
			ctx,
			resourceId: q.resourceId,
			path: q.path,
			branch: q.branch,
			published: q.published,
			scope: q.scope === "catalog" ? q.scope : undefined,
		};
	},
});

export default resolve;
