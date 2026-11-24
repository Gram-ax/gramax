import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import { type CopiedFilesResult, type CopyMoment, type CopySource, copyFilesTo } from "@core/Resource/copiedFiles";
import type { ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import openArticleFiles from "@ext/media/logic/openArticleFiles";
import { Command } from "../../../types/Command";

const copy: Command<
	{
		ctx: Context;
		source: CopySource;
		moment: CopyMoment;
		paths: string[];
		openApi: string[];
		catalogName: string;
		articlePath: Path;
		providerType: ArticleProviderType;
	},
	CopiedFilesResult
> = Command.create({
	path: "article/resource/copy",

	kind: ResponseKind.json,

	middlewares: [new DesktopModeMiddleware(), new ReloadConfirmMiddleware()],

	async do({ ctx, source, moment, paths, openApi, catalogName, articlePath, providerType }) {
		const target = await openArticleFiles(this._app, ctx, { catalogName, articlePath, providerType });
		return copyFilesTo(this._app, ctx, target, { source, moment, paths, openApi });
	},

	params(
		ctx,
		q,
		body: { source: CopySource; copiedAt?: number; copyId?: string; paths: string[]; openApi: string[] },
	) {
		return {
			ctx,
			source: body.source,
			moment: { copiedAt: body.copiedAt, copyId: body.copyId },
			paths: body.paths,
			openApi: body.openApi,
			catalogName: q.catalogName,
			articlePath: new Path(q.articlePath),
			providerType: q.providerType as ArticleProviderType,
		};
	},
});

export default copy;
