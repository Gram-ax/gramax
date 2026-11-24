import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import type Path from "@core/FileProvider/Path/Path";
import HashResourceManager from "@core/Hash/HashItems/HashResourceManager";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import type { ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import findResourceArticle, { type ResourceHost } from "@ext/articleProvider/logic/findResourceArticle";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import { readResourceRequest, servesReadableArticleResource } from "./readableArticleResource";

const get: Command<
	{
		src: Path;
		ctx: Context;
		articlePath: Path;
		catalogName: string;
		mimeType: MimeTypes;
		ifNotExistsErrorText: { title: string; message: string };
		providerType: ArticleProviderType;
		scope?: string;
		host?: ResourceHost;
	},
	{ mime: MimeTypes; hashItem: HashResourceManager } | undefined
> = Command.create({
	path: "article/resource/get",

	kind: ResponseKind.blob,

	catalogReadAlternative: servesReadableArticleResource(readResourceRequest),

	async do({ src, mimeType, catalogName, articlePath, ifNotExistsErrorText, ctx, providerType, scope, host }) {
		const workspace = this._app.wm.current();
		const mime = mimeType ?? MimeTypes?.[src.extension] ?? `application/${src.extension}`;
		const catalog = await workspace.getCatalog(catalogName, ctx);
		if (!catalog) {
			addEvent("no-catalog", Level.Internal, { catalogName });
			return;
		}

		const request = { articlePath, providerType, scope, host, src };
		const found = await findResourceArticle(this._app, ctx, catalog, request);
		if ("refused" in found) {
			addEvent(found.refused, Level.Internal, found.attrs);
			return;
		}

		const { resourceManager } = found;
		if (ifNotExistsErrorText) await resourceManager.assertExists(src, ifNotExistsErrorText);

		return { hashItem: new HashResourceManager(src, resourceManager, ctx), mime };
	},

	params(ctx, q, body) {
		return {
			...readResourceRequest(q),
			ctx,
			mimeType: q.mimeType as MimeTypes,
			catalogName: q.catalogName,
			ifNotExistsErrorText: body,
		};
	},
});

export default get;
