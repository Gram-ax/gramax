import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import type { Tag } from "@ext/markdown/core/render/logic/Markdoc";
import getFragmentScope from "@ext/markdown/elements/fragment/logic/getFragmentScope";
import { errorWordLayout } from "@ext/wordExport/error";
import type { WordBlockChild } from "@ext/wordExport/options/WordTypes";
import { fragmentString } from "@ext/wordExport/options/wordExportSettings";
import type { JSONContent } from "@tiptap/core";

export const fragmentWordLayout: WordBlockChild<JSONContent> = async (props) => {
	const { state, tag, addOptions, wordRenderContext } = props;
	const attrs = tag.attrs;

	if (attrs.content) {
		const children = attrs.content;
		const catalog = addOptions?.fragment?.owner ?? wordRenderContext.catalog;
		const fragment = await ArticleProvider.resolve(catalog, "fragment", attrs.id, getFragmentScope(attrs.type));
		const fragmentAddOptions = { ...addOptions, fragment };
		return (await Promise.all(children.map((child) => state.renderBlock(child as Tag, fragmentAddOptions)))).flat();
	}
	return errorWordLayout(
		fragmentString(wordRenderContext.parserContext.getLanguage()),
		wordRenderContext.parserContext.getLanguage(),
	);
};
