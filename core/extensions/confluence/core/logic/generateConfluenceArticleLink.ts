import type { ConfluenceArticle } from "@ext/confluence/core/model/ConfluenceArticle";
import { resolveConfluenceServerUrl } from "@ext/confluence/core/server/logic/confluenceServerUrl";

const generateConfluenceArticleLink = (article: ConfluenceArticle, isCloud = true): string => {
	const path = article.linkUi.replace(/~/g, "%7E");
	return isCloud ? `${article.domain}/wiki${path}` : resolveConfluenceServerUrl(article.domain, path);
};

export default generateConfluenceArticleLink;
