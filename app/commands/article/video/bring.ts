import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import { newWorkspacePart } from "@core/FileProvider/workspaceParts";
import { readLfsPointer } from "@core/GitLfs/logic/isLikelyLfsPointer";
import HashResourceManager from "@core/Hash/HashItems/HashResourceManager";
import placeResource from "@core/Resource/placeResource";
import ResourceTrash, { isFile } from "@core/Resource/ResourceTrash";
import openArticleFiles, { type ArticleFilesRef, articleFilesRefOf } from "@ext/media/logic/openArticleFiles";

const bring: Command<
	{ ctx: Context; to: ArticleFilesRef; from: ArticleFilesRef; src: Path },
	{ path: string; lfs: boolean } | null
> = Command.create({
	path: "article/video/bring",

	kind: ResponseKind.json,

	middlewares: [new DesktopModeMiddleware(), new ReloadConfirmMiddleware()],

	async do({ ctx, to, from, src }) {
		const source = await openArticleFiles(this._app, ctx, from);
		const target = await openArticleFiles(this._app, ctx, to);
		if (!source || !target) return null;

		const sourcePath = (await source.read())?.videoFilePath(src);
		if (!sourcePath) return null;

		const { fp, workspace, catalog, article } = target;
		const trash = new ResourceTrash(fp);
		const onDisk = await isFile(fp, sourcePath);
		const file = onDisk ? sourcePath : await trash.locate(sourcePath);
		if (!file) return null;
		// Another catalog's storage does not have the object of this pointer.
		if (source.catalog.name !== catalog.name && (await readLfsPointer(fp, file))) return null;

		// Out of the article's lock: copying a large video takes long, and every read and save of the article would wait.
		const copy = onDisk ? newWorkspacePart() : null;
		let placed = false;
		try {
			if (copy) await fp.copy(sourcePath, copy);
			return await target.write(async ({ resourceManager }) => {
				const wanted = new Path(`${article.getFileName()}.${src.extension}`);
				const put = async (to: Path) => {
					if (copy) await fp.move(copy, to);
					else if (!(await trash.take(sourcePath, to))) return false;
					placed = true;
					return true;
				};
				const placement = { fp, workspace, catalog, resourceManager, wanted, baseFileName: wanted.name, put };
				const result = await placeResource(placement);
				if (!result) return null;

				this._app.hashes.deleteHash(new HashResourceManager(result.path, resourceManager, ctx));
				return { path: result.path.value, lfs: result.lfs };
			});
		} finally {
			if (copy && !placed) await fp.delete(copy);
		}
	},

	params(ctx, q) {
		const to = articleFilesRefOf(q.catalogName, q.articlePath, q.providerType);
		const from = articleFilesRefOf(q.fromCatalogName, q.fromArticlePath, q.fromProviderType);
		return { ctx, to, from, src: new Path(q.src) };
	},
});

export default bring;
