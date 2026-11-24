import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import type CompressOptions from "@core/FileProvider/model/CompressOptions";
import { compressOptionsFor, optimalCompressRules } from "@core/FileProvider/model/CompressOptions";
import Path from "@core/FileProvider/Path/Path";
import HashResourceManager from "@core/Hash/HashItems/HashResourceManager";
import { isVideoSizeLimited } from "@core/Resource/assertMaxFileSize";
import placeResource, { stageResource } from "@core/Resource/placeResource";
import { trashedNamesOnce } from "@core/Resource/writeResource";
import type { ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import { isVideoPath } from "@ext/markdown/elements/video/logic/videoFormats";
import openArticleFiles from "@ext/media/logic/openArticleFiles";
import type SettingsResolver from "@ext/settings/logic/SettingsResolver";
import { YamlSettingsStore } from "@ext/settings/logic/SettingsStore";
import type { Workspace } from "@ext/workspace/Workspace";
import assert from "assert";
import { Command } from "../../../types/Command";

/**
 * `compress-images.enabled` is the single user-facing switch: on, every image
 * goes through the optimal preset (WebP); off, the file is stored as-is.
 */
const getCompressOptions = (
	settings: SettingsResolver,
	workspace: Workspace,
	extension: string,
): CompressOptions | null => {
	const compress = settings.resolveWorkspace(new YamlSettingsStore(workspace.yaml()))["compress-images"];
	if (!compress?.enabled) return null;
	return compressOptionsFor(optimalCompressRules(), extension);
};

const set: Command<
	{
		data: Buffer;
		src: Path;
		catalogName: string;
		articlePath: Path;
		ctx: Context;
		providerType: ArticleProviderType;
		force: boolean;
		keepFormat: boolean;
		signal?: AbortSignal;
	},
	{
		path: string;
		/** Whether `.gitattributes` routes the file into LFS; a file outside it is committed and served whole. */
		lfs: boolean;
	}
> = Command.create({
	path: "article/resource/set",

	kind: ResponseKind.json,

	middlewares: [new DesktopModeMiddleware(), new ReloadConfirmMiddleware()],

	async do({ data, src, catalogName, articlePath, ctx, providerType, force, keepFormat, signal }) {
		const { hashes, settings: settingsResolver, appTrash } = this._app;
		const opened = await openArticleFiles(this._app, ctx, { catalogName, articlePath, providerType });
		assert(opened, `article not found: ${articlePath}`);
		const { fp, workspace, catalog, article } = opened;

		const settings = keepFormat ? null : getCompressOptions(settingsResolver, workspace, src.extension);
		const requested =
			settings && settings.target !== src.extension ? new Path(`${src.stripExtension}.${settings.target}`) : src;

		if (!data) return { path: requested.value, lfs: false };
		signal?.throwIfAborted();
		// Out of the article's lock: a large file takes long to write, and every read and save of the article would wait.
		const limitSize = !isVideoPath(requested) || isVideoSizeLimited();
		const part = await stageResource(fp, data, settings, signal, { limitSize });

		let placed = false;
		try {
			const saved = await opened.write(async ({ resourceManager }) => {
				signal?.throwIfAborted();
				const put = async (to: Path) => {
					await fp.move(part, to);
					placed = true;
					return true;
				};
				const baseFileName = requested.name ?? article.getFileName();
				const placement = {
					fp,
					workspace,
					catalog,
					resourceManager,
					wanted: requested,
					baseFileName,
					force,
					alsoTaken: trashedNamesOnce(appTrash, catalog),
					put,
				};
				const result = await placeResource(placement);
				if (!result) return null;
				hashes.deleteHash(new HashResourceManager(result.path, resourceManager, ctx));
				return { path: result.path.value, lfs: result.lfs };
			});
			assert(saved, `the file was not saved into ${articlePath}`);
			return saved;
		} finally {
			if (!placed) await fp.delete(part);
		}
	},

	params(ctx, q, body: { data: Buffer }, signal) {
		const data = body.data;
		const src = new Path(q.src);
		const catalogName = q.catalogName;
		const articlePath = new Path(q.articlePath);
		const providerType = q.providerType as ArticleProviderType;
		const force = q.force === "true";
		const keepFormat = q.keepFormat === "true";
		return { ctx, data, src, catalogName, articlePath, providerType, force, keepFormat, signal };
	},
});

export default set;
