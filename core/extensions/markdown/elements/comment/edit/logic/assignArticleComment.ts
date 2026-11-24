import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";

// The diff finds `<article>.comments.yaml` only among the article's resources: without it the file is published apart from the article.
const assignArticleComment = (context: PrivateParserContext, id: string) => {
	const commentProvider = context.getCatalog().customProviders.commentProvider;
	const articlePath = context.getArticle().ref.path;
	const rm = context.getResourceManager();

	commentProvider.assignComment(id, articlePath);
	rm.set(rm.rootPath.join(rm.basePath).getRelativePath(commentProvider.getFilePath(articlePath)));
};

export default assignArticleComment;
