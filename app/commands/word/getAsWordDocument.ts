import { ResponseKind } from "@app/types/ResponseKind";
import { DownloadMiddleware } from "@core/Api/middleware/DownloadMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import docx from "@dynamicImports/docx";
import CatalogViewRules from "@ext/catalog/views/logic/rules/CatalogViewRules";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import { resolveRootCategory } from "@ext/localization/core/catalogExt";
import t from "@ext/localization/locale/translate";
import ViewLocalizationFilter from "@ext/properties/logic/viewLocalizationFilter";
import RuleProvider from "@ext/rules/RuleProvider";
import SecurityRules from "@ext/security/logic/SecurityRules";
import buildDocumentTree from "@ext/wordExport/DocumentTree/buildDocumentTree";
import { getExportedKeys } from "@ext/wordExport/layouts";
import type { TitleInfo } from "@ext/wordExport/options/WordTypes";
import TemplateProcessor from "@ext/wordExport/TemplateProcessor";
import { MainWordExport, plainWordExport, type WordExportOptions } from "@ext/wordExport/WordExport";
import { Command } from "../../types/Command";

const getAsWordDocument: Command<
	{
		ctx: Context;
		itemPath?: Path;
		isCategory: boolean;
		catalogName: string;
		wordTemplate?: string | Buffer;
		options?: WordExportOptions;
		hideChildLinks?: boolean;
	},
	Buffer
> = Command.create({
	path: "word",
	kind: ResponseKind.file,
	middlewares: [new DownloadMiddleware()],

	async do({ ctx, catalogName, isCategory, itemPath, wordTemplate, options = plainWordExport, hideChildLinks }) {
		const { wm, parser, parserContextFactory } = this._app;
		const workspace = wm.current();
		const catalog = await workspace.getCatalog(catalogName, ctx);
		const isCatalog = itemPath.toString() === "";
		const item = isCatalog
			? resolveRootCategory(catalog, catalog.props, ctx.contentLanguage)
			: catalog.findItemByItemPath(itemPath);
		if (!isCatalog && !new SecurityRules(ctx.user).getItemFilter()(item, catalog))
			throw new Error(`item not found: ${itemPath}`);
		const itemFilters = [
			...new RuleProvider(ctx, undefined, undefined).getItemFilters(),
			new ViewLocalizationFilter().getItemFilter(),
			new CatalogViewRules(catalog).getItemFilter(),
		];
		const filters = [...new RuleProvider(ctx).getItemFilters(), new CatalogViewRules(catalog).getItemFilter()];
		const titlesMap: Map<string, TitleInfo> = new Map();
		// A catalog has no number of its own; an exported section is numbered as the first-level article it is.
		const rootNumber = isCatalog ? "" : "1.";
		const documentTree = await buildDocumentTree(
			isCategory,
			isCatalog,
			item,
			getExportedKeys(),
			catalog,
			ctx,
			parser,
			parserContextFactory,
			filters,
			titlesMap,
			hideChildLinks,
			0,
			rootNumber,
		);
		const wordExport = new MainWordExport(options, titlesMap, catalog, itemFilters, ctx);

		if (wordTemplate) {
			const templateBuffer =
				typeof wordTemplate === "string"
					? await workspace.getAssets().wordTemplates.getContent(wordTemplate)
					: wordTemplate;

			// Not `assert`: `MainMiddleware` replaces a non-`DefaultError` with a generic failure.
			if (!templateBuffer)
				throw new DefaultError(t("word.template.error.template-not-found"), null, {
					titleTemplate: { key: "word.template.error.template-not-found-title", values: {} },
				});

			const docxSections = await wordExport.getSections(documentTree, isCatalog, true);
			const documentProps = {
				title: documentTree.name,
			};

			const templateProcessor = new TemplateProcessor(templateBuffer, docxSections, documentProps);
			const mergedDocument = await templateProcessor.merge();

			return mergedDocument;
		}

		return await (await docx()).Packer.toBuffer(await wordExport.getDocument(documentTree));
	},

	params(ctx, q) {
		const catalogName = q.catalogName;
		const itemPath = new Path(q.itemPath);
		const isCategory = q.isCategory === "true";
		const wordTemplate = q.wordTemplateName;
		const options: WordExportOptions = {
			titleNumber: q.titleNumber === "true",
			articleTitle: q.articleTitle !== "false",
		};
		const hideChildLinks = q.hideChildLinks === "true";

		return { ctx, itemPath, isCategory, catalogName, wordTemplate, options, hideChildLinks };
	},
});

export default getAsWordDocument;
