import { RustFs } from "@core/FileProvider/DiskFileProvider/DFPIntermediateCommands";
import type FileInfo from "@core/FileProvider/model/FileInfo";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";

// Where a move across volumes stages its copy (`staging_path` in crates/fs): in the `.git` of the target's
// repository, or beside a target outside one — a whole catalog's, next to it.
const STAGED_IN_REPOSITORY = new Path(".git/gramax-copying");
const STAGED_BESIDE = /^\..+\.\d+\.\d+\.copying$/;
// A copy still being made is younger: an older one was left by a crash.
const STALE_AFTER_MS = 60 * 60 * 1000;

export const sweepStaleCopies = async (fp: FileProvider, now = Date.now()): Promise<void> => {
	// Not through `fp`: a file provider's delete stages the path in git, and these are inside `.git`.
	const disk = RustFs.disk(fp.rootPath.value);
	const isStale = (item: FileInfo) => now - item.mtimeMs > STALE_AFTER_MS;
	for (const item of await fp.getItems(Path.empty)) {
		const left = item.type === "dir" ? await fp.getItems(item.path.join(STAGED_IN_REPOSITORY)) : [];
		if (STAGED_BESIDE.test(item.name)) left.push(item);
		for (const copy of left.filter(isStale)) await disk.rm(copy.path.value, { recursive: true, force: true });
	}
};
