import type Context from "@core/Context/Context";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import SecurityRules from "@ext/security/logic/SecurityRules";
import { type MaterialIdentity, type MaterialReference, sameMaterialIdentity } from "@ext/serach/Searcher";
import type { Workspace } from "@ext/workspace/Workspace";

/** Resolves and validates a material selection, disambiguating duplicate filenames in a scope by `material.path`. */
export const resolveUsageSelection = async (
	workspace: Workspace,
	ctx: Context,
	reference: MaterialReference,
	requestedMaterial?: MaterialIdentity,
): Promise<MaterialIdentity | null> => {
	const catalog = await workspace.getCatalog(reference.lookedUpIn, ctx);
	if (!catalog || !SecurityRules.canReadCatalog(ctx.user, catalog.perms, catalog.name)) return null;

	const scopeHandler = reference.scope ? catalog.articleScopes.get(reference.scope) : undefined;
	if (requestedMaterial && scopeHandler?.resolveByPath) {
		const byPath = await scopeHandler.resolveByPath(reference.kind, requestedMaterial.path);
		if (!byPath) return null;
		if (!SecurityRules.canReadCatalog(ctx.user, byPath.owner.perms, byPath.owner.name)) return null;
		if (byPath.article.getFileName() !== reference.id) return null;
		const resolved: MaterialIdentity = {
			kind: reference.kind,
			owner: byPath.owner.name,
			path: byPath.article.ref.path.removeExtraSymbols.value,
		};
		return sameMaterialIdentity(requestedMaterial, resolved) ? resolved : null;
	}

	const lookup = await ArticleProvider.lookup(catalog, reference.kind, reference.id, reference.scope);
	if (!lookup.resolved || lookup.unavailable.length) return null;
	if (!SecurityRules.canReadCatalog(ctx.user, lookup.resolved.owner.perms, lookup.resolved.owner.name)) return null;
	const resolved: MaterialIdentity = {
		kind: reference.kind,
		owner: lookup.resolved.owner.name,
		path: lookup.resolved.article.ref.path.removeExtraSymbols.value,
	};
	if (requestedMaterial && !sameMaterialIdentity(requestedMaterial, resolved)) return null;
	return resolved;
};
