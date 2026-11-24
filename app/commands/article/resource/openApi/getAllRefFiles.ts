import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Query from "@core/Api/Query";
import type Context from "@core/Context/Context";
import isYamlDataPath from "@core/FileProvider/Path/isYamlDataPath";
import Path from "@core/FileProvider/Path/Path";
import type { ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import findResourceArticle, { type ResourceRequest, servesFile } from "@ext/articleProvider/logic/findResourceArticle";
import { span } from "@ext/loggers/opentelemetry";
import { getAllRefsFromSpec } from "@ext/markdown/elements/openApi/edit/logic/getAllRefs";
import type { OpenApiRefFiles } from "@ext/markdown/elements/openApi/OpenApiRefFiles";
import * as yaml from "js-yaml";
import { servesReadableArticleResource } from "../readableArticleResource";

const readRefFilesRequest = (q: Query): ResourceRequest => ({
	src: new Path(q.src),
	articlePath: new Path(q.articlePath),
	providerType: q.providerType as ArticleProviderType,
});

const getAllRefFiles: Command<
	{
		src: Path;
		ctx: Context;
		refs?: string[];
		spec?: string;
		articlePath: Path;
		catalogName: string;
		providerType: ArticleProviderType;
	},
	{
		files: OpenApiRefFiles;
	}
> = Command.create({
	path: "article/resource/openApi/getAllRefFiles",

	kind: ResponseKind.json,

	catalogReadAlternative: servesReadableArticleResource(readRefFilesRequest),

	async do({ src, refs, spec, catalogName, articlePath, ctx, providerType }) {
		const workspace = this._app.wm.current();

		const catalog = await workspace.getCatalog(catalogName, ctx);
		if (!catalog) {
			span()?.addEvent("no-catalog", { catalogName });
			return { files: {} };
		}

		const found = await findResourceArticle(this._app, ctx, catalog, { articlePath, providerType, src });
		if ("refused" in found) {
			span()?.addEvent(found.refused, found.attrs);
			return { files: {} };
		}
		const { article, owner } = found;

		const files = await article.parsedContent.read(async (p) => {
			const rm = p.parsedContext?.getResourceManager();
			if (!rm) return {};

			// The article's other files, its videos among them, would be read whole only to fail as YAML.
			const served = (ref: Path) => isYamlDataPath(ref) && servesFile(owner, rm, ref);
			if (!refs) return await getAllRefsFromSpec(src, rm, spec, served);

			const files: OpenApiRefFiles = {};

			await refs
				.filter((ref) => served(new Path(ref)))
				.forEachAsync(async (ref) => {
					const content = await rm.getContent(new Path(ref));
					const str = content?.toString();
					if (!str) return;

					try {
						files[ref] = yaml.load(str);
					} catch (e) {
						const currentSpan = span();
						currentSpan?.addEvent("openapi-ref-parse-failed", {
							path: rm.getAbsolutePath(new Path(ref)).value,
						});
						currentSpan?.recordException(e as Error);
					}
				});
			return files;
		});

		return { files };
	},

	params(ctx, q, body) {
		const refs = Array.isArray(body?.refs) ? body.refs : undefined;
		const spec = typeof body?.spec === "string" ? body.spec : undefined;

		return { ...readRefFilesRequest(q), ctx, catalogName: q.catalogName, refs, spec };
	},
});

export default getAllRefFiles;
