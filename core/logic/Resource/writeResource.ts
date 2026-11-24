import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { AutoLfsCatalog } from "@core/GitLfs/logic/ensureLfsPatternForResource";
import { ensureLfsPatternForResource } from "@core/GitLfs/logic/ensureLfsPatternForResource";
import HashResourceManager from "@core/Hash/HashItems/HashResourceManager";
import type AppTrash from "@core/Resource/AppTrash";
import freeResourcePath from "@core/Resource/freeResourcePath";
import placeResource, { oneAtATimeIn } from "@core/Resource/placeResource";
import { storedForms } from "@core/Resource/ResourceManager";
import type openArticleFiles from "@ext/media/logic/openArticleFiles";
import type { Workspace } from "@ext/workspace/Workspace";

export type TargetArticle = NonNullable<Awaited<ReturnType<typeof openArticleFiles>>>;

/** Names of a folder the trash keeps for undo, by its absolute path: no new file takes them. */
export type TrashedNames = (absoluteDir: Path) => Promise<string[]>;

/** Read once per folder: a paste of many files must not scan the whole trash for each of them. */
export const trashedNamesOnce = (trash: AppTrash, catalog: { name: string; basePath: Path }): TrashedNames => {
	const names = new Map<string, Promise<string[]>>();
	return (absoluteDir) => {
		const dir = catalog.basePath.subDirectory(absoluteDir);
		if (!dir) return Promise.resolve([]);
		if (!names.has(dir.value)) names.set(dir.value, trash.namesIn(catalog.name, dir));
		return names.get(dir.value);
	};
};

/** The file a cut took to the trash, pasted back: it is the one the name is kept for. */
const isTrashedAs = async (trash: AppTrash, catalog: TargetArticle["catalog"], absolute: Path, content: Buffer) => {
	const inCatalog = catalog.basePath.subDirectory(absolute);
	const trashed = inCatalog ? await trash.lastDeleted(catalog.name, inCatalog) : null;
	return trashed?.content.equals(content) ?? false;
};

/** Never over a file that took the place: the new one gets a free name next to it. Written as is, uncompressed. */
export const writeToFreePath = (
	app: Application,
	ctx: Context,
	{ fp, workspace, catalog, write }: TargetArticle,
	src: Path,
	content: Buffer,
	trashedNames: TrashedNames,
): Promise<Path | null> =>
	write(async ({ resourceManager }) => {
		const absolute = resourceManager.getAbsolutePath(src);
		const alsoTaken = async (folder: Path) => {
			const names = await trashedNames(folder);
			const ownName = names.includes(src.nameWithExtension);
			const kept = ownName && (await isTrashedAs(app.appTrash, catalog, absolute, content));
			return kept ? names.filter((name) => name !== src.nameWithExtension) : names;
		};
		const put = async (to: Path) => {
			await fp.write(to, content);
			return true;
		};
		const placement = {
			fp,
			workspace,
			catalog,
			resourceManager,
			wanted: src,
			baseFileName: src.name,
			alsoTaken,
			put,
		};
		const placed = await placeResource(placement);
		if (!placed) return null;
		app.hashes.deleteHash(new HashResourceManager(placed.path, resourceManager, ctx));
		return placed.path;
	});

/** A spec and the files its `$ref`s reach, into a new folder in `dir`: their names stay, and the `$ref`s hold. */
export const writeBundle = (
	fp: FileProvider,
	workspace: Workspace,
	catalog: AutoLfsCatalog,
	dir: Path,
	name: string,
	bundle: Map<string, Buffer>,
	trashedNames: TrashedNames,
): Promise<Path> =>
	oneAtATimeIn(fp.rootPath.join(dir).value, async () => {
		const folder = dir.join(await freeResourcePath(fp, dir, new Path(name), name, await trashedNames(dir)));
		for (const [part, content] of bundle) {
			const file = folder.join(new Path(part));
			await ensureLfsPatternForResource(workspace, catalog, file);
			await fp.write(file, content);
		}
		return folder;
	});

/** The last deleted version of the file, back at its own path; `false` -- the file is there or the trash forgot it. */
export const restoreDeletedFile = async (
	app: Application,
	ctx: Context,
	{ fp, workspace, catalog, write }: TargetArticle,
	src: Path,
): Promise<boolean> =>
	!!(await write(async ({ resourceManager }) => {
		if (await resourceManager.exists(src)) return false;
		// The trash keeps the file under the name it was stored by, which `My%20File.png` may not spell.
		for (const form of storedForms(src)) {
			const absolute = resourceManager.getAbsolutePath(form);
			const inCatalog = catalog.basePath.subDirectory(absolute);
			const deleted = inCatalog ? await app.appTrash.lastDeleted(catalog.name, inCatalog) : null;
			if (!deleted) continue;

			await ensureLfsPatternForResource(workspace, catalog, absolute);
			await fp.write(absolute, deleted.content);
			await app.appTrash.markReturned(deleted.id);
			app.hashes.deleteHash(new HashResourceManager(form, resourceManager, ctx));
			return true;
		}
		return false;
	}));
