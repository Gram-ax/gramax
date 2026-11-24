import type Context from "@core/Context/Context";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import type Path from "@core/FileProvider/Path/Path";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type AppTrash from "@core/Resource/AppTrash";
import { fitsAppTrash } from "@core/Resource/AppTrash";
import type ResourceManager from "@core/Resource/ResourceManager";
import ResourceTrash from "@core/Resource/ResourceTrash";

type TrashCatalog = Pick<ReadonlyCatalog, "name" | "basePath">;

/**
 * Into the trash, then off disk. A video is moved into the video trash: read into memory it could hang the app.
 * Anything else is copied into the app trash, and one that could not be read stays where it is. Off disk means into
 * the system trash on desktop, as a deleted file always went: the app trash keeps its bytes only for a day.
 */
export const trashFile = async (
	trash: AppTrash,
	fp: FileProvider,
	catalog: TrashCatalog,
	file: Path,
	read: () => Promise<Buffer | null>,
): Promise<void> => {
	if (!(await fp.exists(file)) || (await fp.isFolder(file))) return;
	if (!fitsAppTrash(file)) {
		await new ResourceTrash(fp).putAway(file);
		return;
	}
	const inCatalog = catalog.basePath.subDirectory(file);
	if (inCatalog) {
		const content = await read().catch((): null => null);
		if (!content) return;
		await trash.put(catalog.name, inCatalog, content);
	}
	await fp.delete(file, true);
};

/** An LFS object never pulled is pulled first: a cut is pasted from the trash, and a pointer pastes nothing. */
export const trashThenDelete = async (
	trash: AppTrash,
	fp: FileProvider,
	catalog: TrashCatalog,
	resourceManager: ResourceManager,
	src: Path,
	ctx: Context,
): Promise<void> => {
	const stored = await resourceManager.resolveStored(src);
	if (!stored) return;
	await trashFile(trash, fp, catalog, stored.absolutePath, () => resourceManager.getContent(stored.path, ctx));
};
