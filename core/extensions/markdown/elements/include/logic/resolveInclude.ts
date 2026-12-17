import { articleDependency, missingArticle } from "@core/ContentCache/Dependency";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";

const resolveInclude = async (markup: Record<string, string>, context: PrivateParserContext) => {
	const path = new Path(markup.path);
	const gratings = markup.gratings || "##";
	if (!path.extension) path.extension = "md";

	context.getLinkManager().set(path);
	const childPath = context.getArticle().ref.path.parentDirectoryPath.join(path);
	const article = context.getItemByPath(childPath) as Article;
	if (!article) {
		context.dependOn(missingArticle(childPath));
		return { error: { message: "The path specified in the include is not correct" } };
	}

	const header = article.getTitle() ? `${gratings} ${article.getTitle()}\r\n\r\n` : "";
	const text = (await article.getContent()) ?? "";
	context.dependOn(articleDependency(article, text));
	const content = await context.parser.parse(header + text, context);
	return { path: article.ref.path.value, content: content.tree.content };
};

export default resolveInclude;
