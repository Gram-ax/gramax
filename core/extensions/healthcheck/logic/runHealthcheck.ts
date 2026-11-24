import { GRAMAX_EDITOR_URL } from "@app/config/const";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { Article } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import {
	type HealthcheckResult,
	resolveErrorCheckLevels,
	withoutIgnoredRules,
} from "@ext/healthcheck/logic/errorCheckLevels";
import Healthcheck from "@ext/healthcheck/logic/Healthcheck";
import { resolveHealthcheckTargets } from "@ext/healthcheck/logic/healthcheckTargets";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";

/**
 * Checks the catalog for errors. With `filePaths` (paths inside the catalog, as the publish panel sees them) only
 * those articles are parsed and checked; deleted and non-article paths are skipped.
 */
const runHealthcheck = async (
	app: Application,
	ctx: Context,
	catalog: ContextualCatalog,
	filePaths?: unknown,
): Promise<HealthcheckResult> => {
	const { wm, sitePresenterFactory, parser, parserContextFactory } = app;
	const workspace = wm.current();
	const fp = workspace.getFileProvider();

	const parse = async (article: Article) => {
		try {
			await parseContent(article, catalog, ctx, parser, parserContextFactory);
		} catch {
			// an article that fails to parse is reported by the check itself
		}
	};

	const targets = filePaths ? resolveHealthcheckTargets(catalog.deref, filePaths) : undefined;

	if (targets) for (const { item } of targets) await parse(item);
	else await sitePresenterFactory.fromContext(ctx).parseAllItems(catalog);

	const commentProvider = catalog.customProviders.commentProvider;
	const articles = targets?.map(({ item }) => item) ?? catalog.getContentItems();

	const getParserContextFromArticle = (article: Article) =>
		parserContextFactory.fromArticle(
			article,
			catalog,
			convertContentToUiLanguage(ctx.contentLanguage || catalog?.props?.language),
		);

	await commentProvider.parseCatalogComments(articles, getParserContextFromArticle);

	const config = await workspace.config();
	const editorUrl =
		getExecutingEnvironment() === "web"
			? config.webEditorUrl || ctx.domain
			: app.settings.resolveServices(workspace)?.["web-editor"]?.endpoint || GRAMAX_EDITOR_URL;
	const healthcheck = new Healthcheck(fp, catalog, editorUrl.replace(/\/+$/, ""), targets ? parse : undefined);

	const errors = await healthcheck.checkCatalog(targets);
	const levels = resolveErrorCheckLevels(config.errorCheck);
	return { errors: withoutIgnoredRules(errors, levels), levels };
};

export default runHealthcheck;
