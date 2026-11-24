import type CompressOptions from "@core/FileProvider/model/CompressOptions";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import type Path from "@core/FileProvider/Path/Path";
import { newWorkspacePart } from "@core/FileProvider/workspaceParts";
import {
	type AutoLfsCatalog,
	ensureLfsPatternForResource,
	isResourceInLfs,
} from "@core/GitLfs/logic/ensureLfsPatternForResource";
import assertMaxFileSize from "@core/Resource/assertMaxFileSize";
import freeResourcePath from "@core/Resource/freeResourcePath";
import type ResourceManager from "@core/Resource/ResourceManager";
import type { Workspace } from "@ext/workspace/Workspace";
import type { Buffer } from "buffer";

export interface Placement {
	fp: FileProvider;
	workspace: Workspace;
	catalog: AutoLfsCatalog;
	resourceManager: Pick<ResourceManager, "getAbsolutePath">;
	/** Relative to the article. Taken as it is with `force`, otherwise under a name no file of its folder has. */
	wanted: Path;
	baseFileName: string;
	force?: boolean;
	alsoTaken?: (folder: Path) => Promise<string[]>;
	/** Puts the file at its workspace path; `false` when there was nothing to put. */
	put: (absolutePath: Path) => Promise<boolean>;
}

export interface PlacedResource {
	path: Path;
	lfs: boolean;
}

/** The bytes go to a workspace part, outside the article's lock, for `placeResource` to move into place. */
export const stageResource = async (
	fp: FileProvider,
	data: string | Buffer,
	compress: CompressOptions | null,
	signal: AbortSignal | undefined,
	{ limitSize }: { limitSize: boolean },
): Promise<Path> => {
	if (limitSize) assertMaxFileSize(data.length);
	const part = newWorkspacePart();
	try {
		await fp.write(part, data, compress, signal);
	} catch (error) {
		await fp.delete(part);
		throw error;
	}
	return part;
};

const folders = new Map<string, Promise<unknown>>();

// Two articles of one folder have two locks: without this, both may pick the same free name and the second move
// overwrites the first file. `navigator.locks` spans the tabs and desktop windows of a workspace; a server is alone.
export const oneAtATimeIn = <T>(folder: string, place: () => Promise<T>): Promise<T> => {
	const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
	if (locks?.request) return locks.request(`gramax-resource-place:${folder}`, { mode: "exclusive" }, place);

	const previous = folders.get(folder) ?? Promise.resolve();
	const next = previous.then(place, place);
	const tail = next.catch(() => undefined);
	folders.set(folder, tail);
	void tail.then(() => folders.get(folder) === tail && folders.delete(folder));
	return next;
};

const placeResource = async (placement: Placement): Promise<PlacedResource | null> => {
	const { fp, workspace, catalog, resourceManager, wanted, baseFileName, force, alsoTaken, put } = placement;
	const folder = resourceManager.getAbsolutePath(wanted).parentDirectoryPath;
	// Before the file: the mask must reach the index ahead of the file it covers. It goes by the extension, which the
	// free name keeps.
	await ensureLfsPatternForResource(workspace, catalog, resourceManager.getAbsolutePath(wanted));

	return oneAtATimeIn(fp.rootPath.join(folder).value, async () => {
		const taken = force || !alsoTaken ? [] : await alsoTaken(folder);
		const path = force ? wanted : await freeResourcePath(fp, folder, wanted, baseFileName, taken);
		const absolutePath = resourceManager.getAbsolutePath(path);
		const lfs = await isResourceInLfs(catalog, absolutePath);
		return (await put(absolutePath)) ? { path, lfs } : null;
	});
};

export default placeResource;
