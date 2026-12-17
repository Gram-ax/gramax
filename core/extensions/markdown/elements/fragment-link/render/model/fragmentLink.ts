import { fragmentDependency, materialDependencyEvidence } from "@core/ContentCache/Dependency";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import { hasNotReadyScope } from "@ext/articleProvider/logic/ArticleScopes";
import type { FragmentReference, FragmentRenderData } from "@ext/markdown/elements/fragment/edit/model/types";
import getFragmentScope from "@ext/markdown/elements/fragment/logic/getFragmentScope";
import { missingFragment } from "@ext/markdown/elements/fragment/logic/resolveFragment";
import type PrivateParserContext from "../../../../core/Parser/ParserContext/PrivateParserContext";
import type { Schema } from "../../../../core/render/logic/Markdoc/index";

export type FragmentLinkAttributes = FragmentReference & Pick<FragmentRenderData, "material" | "reference" | "error">;

export const resolveFragmentLink = async (
	context: PrivateParserContext | undefined,
	id: string,
	type?: string | null,
): Promise<FragmentLinkAttributes> => {
	const scope = getFragmentScope(type);
	if (!context || !id) return { id };
	const catalog = context.getCatalog();
	if (!catalog) return { id };
	if (!scope) context.fragment.add(id);
	try {
		const queriedScopes: string[] = [];
		const lookup = await ArticleProvider.lookup(catalog, "fragment", id, scope, (name) => {
			queriedScopes.push(name);
			context.dependOnScope(name);
		});
		const dependency = fragmentDependency(catalog, scope, id, lookup.resolved);
		context.dependOn(dependency);
		if (lookup.unavailable.length) context.markIncomplete();
		if (lookup.resolved) {
			if (await hasNotReadyScope(catalog.articleScopes, queriedScopes.slice(0, -1))) context.markIncomplete();
			return { id, ...materialDependencyEvidence(dependency) };
		}

		const { error } = await missingFragment(catalog, id, scope, lookup.unavailable);
		if (error?.reason === "unavailable" || error?.reason === "scope-not-ready") context.markIncomplete();
		return { id, error };
	} catch {
		context.markIncomplete();
		return { id, error: { reason: "unavailable", id, scopes: [] } };
	}
};

export const fragmentLink: Schema = {
	render: "Fragment-link",
	selfClosing: false,
	attributes: {
		id: { type: String },
		type: { type: String },
		branch: { type: String },
	},
};
