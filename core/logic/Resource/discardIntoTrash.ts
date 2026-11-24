import type Application from "@app/types/Application";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import readIfFile from "@core/FileProvider/utils/readIfFile";
import type AppTrash from "@core/Resource/AppTrash";
import { fitsAppTrash } from "@core/Resource/AppTrash";
import fileHash from "@core/Resource/fileHash";
import ResourceTrash from "@core/Resource/ResourceTrash";
import { trashFile } from "@core/Resource/trashResources";

export interface DiscardUndo {
	trashIds: string[];
	restored: string[];
	/** Videos are moved, not copied: each to the entry of the video trash it went to. */
	videos: { path: string; entry: string }[];
}

interface DiscardTarget {
	fp: FileProvider;
	trash: AppTrash;
	catalogName: string;
	catalogRoot: Path;
}

export const discardTarget = (app: Application, catalog: { name: string; basePath: Path }): DiscardTarget => ({
	fp: app.wm.current().getFileProvider(),
	trash: app.appTrash,
	catalogName: catalog.name,
	catalogRoot: catalog.basePath,
});

/**
 * Discard throws away what was never published: the trash keeps it for a day. The bytes are kept before git
 * touches a file -- a discard or a trash write failing half-way must not leave a version that exists nowhere --
 * and become a deletion only for the files the discard did change, at the moment it did.
 */
export const discardIntoTrash = async (
	{ fp, trash, catalogName, catalogRoot }: DiscardTarget,
	paths: Path[],
	discard: () => Promise<void>,
): Promise<DiscardUndo> => {
	// Only a hash stays in memory: a discard of a whole import must not hold all of its bytes at once.
	const before = new Map<string, { hash: string | null; draftId: string | null }>();
	for (const path of paths.filter(fitsAppTrash)) {
		const content = await readIfFile(fp, catalogRoot.join(path));
		const draftId = content ? await trash.keep(catalogName, path, content) : null;
		before.set(path.value, { hash: content ? await fileHash(content) : null, draftId });
	}

	// Moved out before git runs: git then puts back the published version or, for a new video, finds nothing to delete.
	const videoTrash = new ResourceTrash(fp);
	const videos: DiscardUndo["videos"] = [];
	const absentVideos: Path[] = [];
	for (const path of paths.filter((path) => !fitsAppTrash(path))) {
		const entry = await videoTrash.putAway(catalogRoot.join(path));
		if (entry) videos.push({ path: path.value, entry });
		else absentVideos.push(path);
	}

	const undo: DiscardUndo = { trashIds: [], restored: [], videos };
	const settle = async (path: string, { hash, draftId }: { hash: string | null; draftId: string | null }) => {
		const after = await readIfFile(fp, catalogRoot.join(new Path(path)));
		if (!hash) {
			if (after) undo.restored.push(path);
		} else if (!after || (await fileHash(after)) !== hash) {
			const recordAnew = async () => trash.put(catalogName, new Path(path), await trash.draftContent(draftId));
			undo.trashIds.push(await trash.confirm(draftId).catch(recordAnew));
		} else await trash.drop(draftId).catch(() => undefined);
	};

	let failure: unknown = null;
	await discard().catch((e) => (failure = e));
	for (const [path, kept] of before) await settle(path, kept).catch((e) => (failure ??= e));
	for (const path of absentVideos) if (await fp.exists(catalogRoot.join(path))) undo.restored.push(path.value);
	if (failure) {
		// No undo reaches the client: what the failed discard did change goes back now.
		await undoDiscard({ fp, trash, catalogName, catalogRoot }, undo).catch(() => undefined);
		throw failure;
	}
	return undo;
};

/**
 * Puts back what the discard took off disk and takes away what it brought back. What was written there since
 * goes to the trash first: undo must not erase the edits made after the discard.
 */
export const undoDiscard = async (
	{ fp, trash, catalogName, catalogRoot }: DiscardTarget,
	{ trashIds, restored, videos }: DiscardUndo,
): Promise<void> => {
	const inCatalog = (path: string) => {
		const file = catalogRoot.join(new Path(path));
		return catalogRoot.subDirectory(file) ? file : null;
	};

	for (const id of trashIds) {
		const record = await trash.record(id, catalogName);
		const file = record?.content ? inCatalog(record.path) : null;
		if (!file) continue;
		const current = await readIfFile(fp, file);
		if (current && !current.equals(record.content)) await trash.put(catalogName, new Path(record.path), current);
		await fp.write(file, record.content);
	}
	const catalog = { name: catalogName, basePath: catalogRoot };
	for (const path of restored) {
		const file = inCatalog(path);
		if (file) await trashFile(trash, fp, catalog, file, () => fp.readAsBinary(file));
	}
	const videoTrash = new ResourceTrash(fp);
	for (const { path, entry } of videos) {
		const file = inCatalog(path);
		if (!file) continue;
		await videoTrash.putAway(file);
		await videoTrash.takeOut(entry, file);
	}
};
