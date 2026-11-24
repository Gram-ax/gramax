import { Tag } from "@ext/markdown/core/render/logic/Markdoc";
import getTextByProperty from "@ext/markdown/elements/inlineProperty/edit/logic/getTextByProperty";
import { resolveExportScopeProperty } from "@ext/markdown/elements/inlineProperty/edit/logic/resolveExportProperty";
import getTemplateProperties from "@ext/templates/logic/getTemplateProperties";
import type { WordInlineChild } from "../../../../wordExport/options/WordTypes";

export const inlinePropertyWordLayout: WordInlineChild = async ({ state, tag, addOptions, wordRenderContext }) => {
	const attrs = "attributes" in tag ? tag.attributes : tag.attrs;
	if (!attrs?.bind) return [];

	const article = wordRenderContext.parserContext.getArticle();
	const catalog = wordRenderContext.catalog;
	const templateProperties = article.props.template
		? await getTemplateProperties(catalog, article.props.template)
		: [];
	const catalogProperties = templateProperties.length > 0 ? templateProperties : catalog.props.properties;

	const resolved = resolveExportScopeProperty(catalog, catalogProperties, article.props?.properties, attrs.bind);
	if (!resolved) return [];

	const displayValue = getTextByProperty(resolved.property, resolved.exists);

	return state.renderInline(new Tag("p", {}, [displayValue]), { ...(addOptions ?? {}) });
};
