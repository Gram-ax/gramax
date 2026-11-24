import { Tag } from "@ext/markdown/core/render/logic/Markdoc";
import getTextByProperty from "@ext/markdown/elements/inlineProperty/edit/logic/getTextByProperty";
import { resolveExportScopeProperty } from "@ext/markdown/elements/inlineProperty/edit/logic/resolveExportProperty";
import { paragraphCase } from "@ext/markdown/elements/paragraph/pdf/paragraph";
import type { pdfRenderContext } from "@ext/pdfExport/parseNodesPDF";
import getTemplateProperties from "@ext/templates/logic/getTemplateProperties";
import type { JSONContent } from "@tiptap/core";
import type { Content } from "pdfmake/interfaces";

export const inlinePropertyHandler = async (tag: Tag | JSONContent, context: pdfRenderContext): Promise<Content[]> => {
	const attrs = "attributes" in tag ? tag.attributes : tag.attrs;
	if (!attrs?.bind) return [];

	const article = context.parserContext.getArticle();
	const catalog = context.catalog;
	const templateProperties = article.props.template
		? await getTemplateProperties(catalog, article.props.template)
		: [];
	const catalogProperties = templateProperties.length > 0 ? templateProperties : catalog.props.properties;

	const resolved = resolveExportScopeProperty(catalog, catalogProperties, article.props?.properties, attrs.bind);
	if (!resolved) return [];

	const displayValue = getTextByProperty(resolved.property, resolved.exists);

	const content = await paragraphCase(new Tag("p", {}, [displayValue]), context);
	return content;
};
