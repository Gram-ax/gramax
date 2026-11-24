import type ResourceManager from "@core/Resource/ResourceManager";
import type { ResolvedArticle } from "@ext/articleProvider/logic/ArticleScopes";
import type ParserContext from "@ext/markdown/core/Parser/ParserContext/ParserContext";
import { parseFragment } from "@ext/markdown/elements/fragment/logic/resolveFragment";
import type { AddOptionsWord } from "@ext/wordExport/options/WordTypes";

const getWordResourceManager = async (
	addOptions: AddOptionsWord,
	parserContext: ParserContext,
	resourceManager: ResourceManager,
) => {
	return (
		(addOptions?.fragment && (await getFragmentResourceManager(addOptions.fragment, parserContext))) ||
		resourceManager
	);
};

const getFragmentResourceManager = async (
	{ article, owner }: ResolvedArticle,
	parserContext: ParserContext,
): Promise<ResourceManager> => {
	const content = await parseFragment(article, parserContext.createContext(article, owner));
	return content.parsedContext.getResourceManager();
};

export default getWordResourceManager;
