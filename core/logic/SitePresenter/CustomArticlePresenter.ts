import Path from "@core/FileProvider/Path/Path";
import type { ItemRef } from "@core/FileStructue/Item/ItemRef";
import type CustomArticle from "@core/SitePresenter/customArticles/model/CustomArticle";
import { type PageError, pageErrorCode } from "@core/SitePresenter/types/ArticlePage";
import t from "@ext/localization/locale/translate";
import matter from "gray-matter";
import { Article, type ArticleProps } from "../FileStructue/Article/Article";
import welcome from "./customArticles/welcome";

/** The title of the stand-in page — the tab, the breadcrumb, and its own heading, from one string. */
const titles: Record<CustomArticle, () => string> = {
	welcome: () => "",
	403: () => t("article.page-error.forbidden.title"),
	500: () => t("article.page-error.unknown.title"),
	Article404: () => t("article.page-error.article-not-found.title"),
	Catalog404: () => t("article.page-error.catalog-not-found.title"),
};

/** The one place that turns a stand-in's name and props into the reason shown on its page. */
const pageErrors: Record<CustomArticle, (props?: Record<string, string>) => PageError> = {
	welcome: () => undefined,
	403: () => ({ kind: "forbidden" }),
	500: (props) => ({ kind: "unknown", path: props?.path, reason: props?.reason }),
	Article404: (props) => ({ kind: "article-not-found", path: props?.path ?? "" }),
	// Callers hand over the whole path; only its first segment names the missing catalog.
	Catalog404: (props) => ({ kind: "catalog-not-found", path: (props?.path ?? "").split("/")[0] }),
};

/** An article Gramax writes itself to stand in for another. Its title is its own, not the slug it replaces. */
export class StandInArticle extends Article {
	pageError?: PageError;

	override getTitle(): string {
		return (this._props.title as string) ?? "";
	}
}

export default class CustomArticlePresenter {
	getArticle(name: CustomArticle, props?: Record<string, string>, ref?: ItemRef): Article {
		return this._createErrorArticle(name, props, ref);
	}

	protected _createErrorArticle(name: CustomArticle, props?: Record<string, string>, ref?: ItemRef): Article {
		// `welcome` is the one stand-in with a body; the rest render from `pageError`.
		const md = name === "welcome" ? matter(welcome()) : { content: "", data: { title: titles[name]() } };

		const pageError = pageErrors[name](props);
		const code = pageErrorCode(pageError);

		const article = new StandInArticle({
			ref: ref ?? {
				path: Path.empty,
				storageId: "",
			},
			content: md.content ?? "",
			parent: null,
			props: md.data as ArticleProps,
			logicPath: props?.logicPath || name,
			lastModified: Date.now(),
			error: code ? { type: "status", code } : undefined,
			fs: null,
		});

		article.pageError = pageError;
		return article;
	}
}
