import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import { RustFs } from "@core/FileProvider/DiskFileProvider/DFPIntermediateCommands";
import IoError, { isNotFound } from "@core/FileProvider/DiskFileProvider/DFPIOError";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { diskPathOf } from "@core/FileProvider/ResourceReadSource";
import { newWorkspacePart } from "@core/FileProvider/workspaceParts";
import type { Article } from "@core/FileStructue/Article/Article";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import { type LfsPointer, readLfsPointer } from "@core/GitLfs/logic/isLikelyLfsPointer";
import { resolveGitLfsSourceData } from "@core/GitLfs/logic/pullGitLfsObjects";
import { parseWith } from "@core/Resource/fileReferrers";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import resolveGitDirectory from "@ext/git/core/resolveGitDirectory";
import t from "@ext/localization/locale/translate";
import assert from "assert";

class MoveAttachmentError extends DefaultError {
	constructor(file: Path, ctx: Context, cause?: Error) {
		super(t("article.move.attachment-unavailable", { name: file.nameWithExtension }, ctx.ui), cause, {
			showCause: true,
		});
	}
}

const withAttachmentError = async <T>(file: Path, ctx: Context, action: () => Promise<T>): Promise<T> => {
	try {
		return await action();
	} catch (error) {
		if (error instanceof MoveAttachmentError) throw error;
		if (error instanceof DefaultError || error instanceof LibGit2Error || error instanceof IoError)
			throw new MoveAttachmentError(file, ctx, error);
		throw error;
	}
};

const sectionFiles = async (fp: FileProvider, folder: Path): Promise<Path[]> => {
	const files: Path[] = [];
	for (const item of await fp.getItems(folder)) {
		if (item.name === ".git") continue;
		if (item.type === "dir") files.push(...(await sectionFiles(fp, item.path)));
		else if (item.type === "file") files.push(item.path);
	}
	return files;
};

const filesOf = async (
	app: Application,
	ctx: Context,
	catalog: ContextualCatalog,
	article: Article,
): Promise<Path[]> => {
	const fp = app.wm.current().getFileProvider();
	if (article.type === ItemType.category) return sectionFiles(fp, article.ref.path.parentDirectoryPath);

	await parseWith(app, ctx, catalog)(article);
	return article.parsedContent.read(async (parsed) => {
		const resources = parsed.parsedContext.getResourceManager();
		const stored = await Promise.all(resources.resources.map((resource) => resources.resolveStored(resource)));
		return stored.filter(Boolean).map(({ absolutePath }) => absolutePath);
	});
};

const hasObject = async (disk: RustFs, path: string, size: number): Promise<boolean> => {
	try {
		const stat = await disk.stat(path);
		return stat.isFile() && stat.size === size;
	} catch (error) {
		if (isNotFound(error)) return false;
		throw error;
	}
};

type PreparedFile = { file: Path; pointer: LfsPointer; part?: Path };

export default async function prepareMoveLfsFiles(
	app: Application,
	ctx: Context,
	catalog: ContextualCatalog,
	article: Article,
): Promise<void> {
	const fp = app.wm.current().getFileProvider();
	const files: PreparedFile[] = [];
	for (const file of await filesOf(app, ctx, catalog, article)) {
		const pointer = await withAttachmentError(file, ctx, async () =>
			(await fp.isFolder(file)) ? null : readLfsPointer(fp, file),
		);
		if (pointer) files.push({ file, pointer });
	}
	if (!files.length) return;

	const repo = catalog.repo;
	const repoPath = repo?.gvc && diskPathOf(fp, repo.gvc.getPath());
	if (!repoPath) throw new MoveAttachmentError(files[0].file, ctx);
	const objects = (await withAttachmentError(files[0].file, ctx, () => resolveGitDirectory(repoPath))).join(
		new Path("lfs/objects"),
	);
	const disk = RustFs.disk("");
	const assertUnchanged = ({ file, pointer }: PreparedFile) =>
		withAttachmentError(file, ctx, async () => {
			const current = await readLfsPointer(fp, file);
			if (current?.oid !== pointer.oid || current.size !== pointer.size) throw new MoveAttachmentError(file, ctx);
		});

	try {
		for (const prepared of files) {
			const { file, pointer } = prepared;
			const { oid, size } = pointer;
			const objectPath = objects.join(new Path(`${oid.slice(0, 2)}/${oid.slice(2, 4)}/${oid}`)).value;
			await withAttachmentError(file, ctx, async () => {
				if (!(await hasObject(disk, objectPath, size))) {
					const source = await resolveGitLfsSourceData({ catalog, ctx, rp: app.rp });
					if (!source) throw new MoveAttachmentError(file, ctx);
					const relative = repo.gvc.getPath().subDirectory(file);
					if (!relative) throw new MoveAttachmentError(file, ctx);
					// Read current working-copy pointers, including unpublished renames; checkout would restore HEAD over edits.
					await repo.gvc.pullLfsObjects(source, [relative], false);
				}
				if (!(await hasObject(disk, objectPath, size))) throw new MoveAttachmentError(file, ctx);

				prepared.part = newWorkspacePart();
				await fp.mkdir(prepared.part.parentDirectoryPath);
				const partPath = diskPathOf(fp, prepared.part);
				assert(partPath, "Workspace parts must be on disk");
				await disk.copy(objectPath, partPath);
				if (!(await hasObject(disk, partPath, size))) throw new MoveAttachmentError(file, ctx);
			});
		}

		// Every download and temporary copy must succeed before any working file or replacement article changes.
		for (const prepared of files) await assertUnchanged(prepared);
		for (const prepared of files) {
			await assertUnchanged(prepared);
			await withAttachmentError(prepared.file, ctx, () => fp.move(prepared.part, prepared.file));
		}
	} finally {
		for (const { part } of files) if (part) await fp.delete(part);
	}
}
