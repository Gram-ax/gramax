import type Context from "@core/Context/Context";
import type { Article } from "@core/FileStructue/Article/Article";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type SitePresenter from "@core/SitePresenter/SitePresenter";
import ArticleProvider, { type ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";
import type MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";
import type ParserContextFactory from "@ext/markdown/core/Parser/ParserContext/ParserContextFactory";
import type { JSONContent } from "@tiptap/core";

/** `pathname` is empty for a service article: a fragment has no page of its own. */
export type ReformatArticle = {
	path: string;
	title: string;
	/** Outermost first. */
	breadcrumb: { title: string; pathname: string }[];
	pathname: string;
};

export type ReformatSkipped = ReformatArticle & { reason: "parse" };

export type ReformatCount = { read: number; written: number };

export type ReformatResult = ReformatCount & {
	tree: ReformatCount;
	byProvider: Partial<Record<ArticleProviderType, ReformatCount>>;
	/** What was rewritten -- or, on a dry run, what would have been. */
	changed: ReformatArticle[];
	skipped: ReformatSkipped[];
};

export type ReformatDeps = {
	parser: MarkdownParser;
	formatter: MarkdownFormatter;
	parserContextFactory: ParserContextFactory;
	sitePresenter: SitePresenter;
};

const emptyCount = (): ReformatCount => ({ read: 0, written: 0 });

/** An article whose markup does not parse is left as it is and named in `skipped`, not passed over silently. */
export const reformatCatalog = async (
	catalog: ContextualCatalog,
	deps: ReformatDeps,
	ctx: Context,
	options?: { dryRun?: boolean },
): Promise<ReformatResult> => {
	const { parser, formatter, parserContextFactory, sitePresenter } = deps;
	const dryRun = options?.dryRun ?? false;
	const result: ReformatResult = {
		...emptyCount(),
		tree: emptyCount(),
		byProvider: {},
		changed: [],
		skipped: [],
	};
	const language = convertContentToUiLanguage(ctx.contentLanguage || catalog.props.language);

	const contextOf = (article: Article) => parserContextFactory.fromArticle(article, catalog, language);

	// Null when the file is already standard: writing it anyway would put every file of the catalog in `git status`.
	// The body is compared trimmed, so the line break the file has to end with is checked on the file itself.
	const standardForm = async (article: Article, editTree: JSONContent) => {
		const content = await formatter.render(editTree, await contextOf(article));
		if (content !== (await article.getContent())) return content;
		const file = await article.readFile();
		return file && !/[^\r\n]\r?\n$/.test(file) ? content : null;
	};

	// `parseAllItems` swallows what it cannot parse and never reaches the root category or service articles.
	const editTreeOf = async (article: Article): Promise<JSONContent> => {
		const parsed = await article.parsedContent?.read();
		if (parsed?.editTree) return parsed.editTree;

		try {
			const context = await contextOf(article);
			await article.parsedContent.write(async () => parser.parse(await article.getContent(), context));
			return (await article.parsedContent.read())?.editTree ?? null;
		} catch {
			return null;
		}
	};

	const pathOf = (article: Article) => article.ref.path.value.slice(`${catalog.name}/`.length);

	const pathnameOf = (article: Article) => catalog.getPathname(article).catch(() => "");

	// The catalog root is left out of the trail: the person is already in the catalog.
	const breadcrumbOf = async (article: Article) => {
		const trail: ReformatArticle["breadcrumb"] = [];

		for (let parent = article.parent; parent?.parent; parent = parent.parent) {
			trail.unshift({ title: parent.getTitle(), pathname: await pathnameOf(parent as unknown as Article) });
		}

		return trail;
	};

	// `getPathname` builds an address for a fragment too, but nothing opens there.
	const describe = async (article: Article, service = false): Promise<ReformatArticle> => ({
		path: pathOf(article),
		title: article.getTitle(),
		breadcrumb: service ? [] : await breadcrumbOf(article),
		pathname: service ? "" : await pathnameOf(article),
	});

	const skip = async (article: Article, service = false) =>
		result.skipped.push({ ...(await describe(article, service)), reason: "parse" });

	await sitePresenter.parseAllItems(catalog);

	// Not the catalog root: its content is `.doc-root.yaml`, and the formatter would rewrite the config as an article.
	for (const article of catalog.getContentItems()) {
		result.read++;
		result.tree.read++;

		const editTree = await editTreeOf(article);
		if (!editTree) {
			await skip(article);
			continue;
		}

		const content = await standardForm(article, editTree);
		if (content === null) continue;

		result.written++;
		result.tree.written++;
		result.changed.push(await describe(article));
		if (dryRun) continue;

		const context = await contextOf(article);
		await article.updateContent(content);
		await article.parsedContent.write(async () => parser.parse(await article.getContent(), context));
		await article.events.emit("item-update-content", { item: article });
	}

	const providers = Object.values(catalog.customProviders).filter(
		(provider): provider is ArticleProvider => provider instanceof ArticleProvider,
	);

	for (const provider of providers) {
		const count = emptyCount();
		result.byProvider[provider.type] = count;

		for (const article of await provider.getArticleList()) {
			result.read++;
			count.read++;

			const editTree = await editTreeOf(article);
			if (!editTree) {
				await skip(article, true);
				continue;
			}

			const content = await standardForm(article, editTree);
			if (content === null) continue;

			result.written++;
			count.written++;
			result.changed.push(await describe(article, true));
			if (dryRun) continue;

			await provider.updateContent(article.ref.path.name, editTree, formatter, parserContextFactory, parser, ctx);
		}
	}

	return result;
};

export default reformatCatalog;
