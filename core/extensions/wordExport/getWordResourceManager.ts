import type Context from "@core/Context/Context";
import type ResourceManager from "@core/Resource/ResourceManager";
import type { ResolvedArticle } from "@ext/articleProvider/logic/ArticleScopes";
import type ParserContext from "@ext/markdown/core/Parser/ParserContext/ParserContext";
import { parseFragment } from "@ext/markdown/elements/fragment/logic/resolveFragment";
import type { AddOptionsWord, WordRenderContext } from "@ext/wordExport/options/WordTypes";

const getWordResourceManager = async (addOptions: AddOptionsWord, wordRenderContext: WordRenderContext) => {
	const { parserContext, resourceManager, ctx } = wordRenderContext;
	return (
		(addOptions?.fragment && (await getFragmentResourceManager(addOptions.fragment, parserContext, ctx))) ||
		resourceManager
	);
};

const getFragmentResourceManager = async (
	{ article, owner }: ResolvedArticle,
	parserContext: ParserContext,
	ctx: Context,
): Promise<ResourceManager> => {
	const content = await parseFragment(article, parserContext.createContext(article, owner));
	return content.parsedContext.getResourceManager().withContext(ctx);
};

export default getWordResourceManager;
