import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import itemAtItemPath from "@ext/articleProvider/logic/itemAtItemPath";
import materializeMine from "@ext/git/core/GitConflict/logic/materializeMine";
import materializeMineProperties from "@ext/git/core/GitConflict/logic/materializeMineProperties";
import type { MergedArticle } from "@ext/git/core/GitConflict/logic/mergeArticle";
import mergeArticle from "@ext/git/core/GitConflict/logic/mergeArticle";
import { catalogKnowsProperty } from "@ext/git/core/GitConflict/logic/mergeProperties";
import readConflictSides, { readFrozenSide } from "@ext/git/core/GitConflict/logic/readConflictSides";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import { createPrivateParserContext } from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";

const getMergedArticle: Command<{ ctx: Context; catalogName: string; articlePath: Path }, MergedArticle | null> =
	Command.create({
		path: "versionControl/mergeConflict/getMergedArticle",

		kind: ResponseKind.json,

		middlewares: [new AuthorizeMiddleware()],

		async do({ ctx, catalogName, articlePath }) {
			const { parser, parserContextFactory, wm } = this._app;
			const catalog = await wm.current().getCatalog(catalogName, ctx);
			if (!catalog) return null;

			const article = await itemAtItemPath<Article>(catalog, articlePath);
			const manifest = catalog.repo.conflictManifest;
			if (!article || !manifest) return null;

			const record = (await manifest.read()).files[catalog.getRepositoryRelativePath(article.ref).value];
			if (!record) return null;

			const sides = await readConflictSides(record, manifest);
			if (!sides) return null;

			const context = await parserContextFactory.fromArticle(
				article,
				catalog,
				convertContentToUiLanguage(ctx.contentLanguage || catalog.props.language),
			);
			const privateContext = createPrivateParserContext(context);
			const parse = (markdown: string) => parser.editParse(markdown, privateContext);

			const workingCopy = await article.getContent();
			const snapshot = await readFrozenSide(record.mineFallback, manifest);
			const mine = await materializeMine(workingCopy, snapshot, parse);
			const mineProps = materializeMineProperties(workingCopy, snapshot);
			return mine && mineProps
				? mergeArticle(
						sides,
						mine,
						mineProps,
						parse,
						getSchema(),
						catalogKnowsProperty(catalog.props.properties),
					)
				: null;
		},

		params(ctx, q) {
			return { articlePath: new Path(q.path), catalogName: q.catalogName, ctx };
		},
	});

export default getMergedArticle;
