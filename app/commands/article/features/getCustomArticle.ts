import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type CustomArticle from "@core/SitePresenter/customArticles/model/CustomArticle";
import { isCustomArticle } from "@core/SitePresenter/customArticles/model/CustomArticle";

// biome-ignore lint/suspicious/noExplicitAny: idc
const getCustomArticle: Command<{ name?: CustomArticle; props: any }, { title: string; content: string } | null> =
	Command.create({
		path: "article/features/getCustomArticle",

		kind: ResponseKind.json,

		middlewares: [],

		async do({ name, props }) {
			if (!isCustomArticle(name)) return null;
			const { customArticlePresenter, parser } = this._app;

			const article = customArticlePresenter.getArticle(name, props);
			if (article && (await article.parsedContent.isNull())) {
				await article.parsedContent.write(async () => parser.parse(await article.getContent()));
			}

			return {
				title: article?.getTitle() ?? "None article",
				content: await article.parsedContent.read((content) => (content ? JSON.stringify(content.tree) : "")),
			};
		},

		params(ctx, q, body) {
			const name = isCustomArticle(q.name) ? q.name : undefined;
			return { ctx, name, props: body };
		},
	});

export default getCustomArticle;
