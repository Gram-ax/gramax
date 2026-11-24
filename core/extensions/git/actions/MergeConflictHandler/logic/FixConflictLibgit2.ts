import { isNotFound } from "@core/FileProvider/DiskFileProvider/DFPIOError";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import gitMergeConverter from "@ext/git/actions/MergeConflictHandler/logic/GitMergeConverter";
import haveConflictWithFileDelete from "@ext/git/actions/MergeConflictHandler/logic/haveConflictWithFileDelete";
import markDifferences from "@ext/git/actions/MergeConflictHandler/logic/markDifferences";
import { MergeConflictParser } from "@ext/git/actions/MergeConflictHandler/Monaco/logic/mergeConflictParser";
import GitMergeStatus from "@ext/git/actions/MergeConflictHandler/model/GitMergeStatus";
import type GitCommands from "@ext/git/core/GitCommands/GitCommands";
import type { MergeResult } from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";
import ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import type { FrozenConflictSide } from "@ext/git/core/GitConflict/model/ArticleConflict";
import type GitStash from "@ext/git/core/model/GitStash";
import type { GitVersion } from "@ext/git/core/model/GitVersion";

const readFrozenSide = async (provider: ConflictManifestProvider, side: FrozenConflictSide | null): Promise<string> => {
	if (!side) throw new Error("Conflict status references a missing frozen side");
	const snapshot = await provider.readSnapshot(side);
	if (snapshot.kind === "unavailable") throw new Error(`Frozen conflict snapshot is unavailable: ${side.oid}`);
	return snapshot.content;
};

const readOptional = async (fp: FileProvider, path: Path): Promise<string | undefined> => {
	try {
		return await fp.read(path);
	} catch (error) {
		if (isNotFound(error)) return;
		throw error;
	}
};

const fixMerge = async (
	mergeResult: MergeResult,
	fp: FileProvider,
	repPath: Path,
	gitCommands: GitCommands,
	currentHash: GitVersion,
	theirsBranchHashOrStash: GitVersion | GitStash,
): Promise<MergeResult> => {
	const filesToAdd: Path[] = [];
	const conflictManifest = new ConflictManifestProvider(repPath, fp);
	const promiseResult = mergeResult.map(async (r): Promise<typeof r> => {
		const convertedStatus = gitMergeConverter([r])[0];
		const filePath = convertedStatus.path;
		const upstreamPath = new Path(`${filePath}~Updated upstream`);
		const upstreamContent = await readOptional(fp, repPath.join(upstreamPath));

		if (upstreamContent !== undefined) {
			const stashedPath = new Path(`${filePath}~Stashed changes`);
			const stashedContent = await fp.read(repPath.join(stashedPath));

			const isContentEqual = upstreamContent === stashedContent;

			const commonFileContent = isContentEqual
				? upstreamContent
				: markDifferences(upstreamContent, stashedContent, "Updated upstream", "Stashed changes");

			await fp.write(repPath.join(new Path(filePath)), commonFileContent);
			await fp.delete(repPath.join(upstreamPath));
			await fp.delete(repPath.join(stashedPath));

			if (isContentEqual) {
				filesToAdd.push(new Path(filePath));
				return;
			}
		} else {
			const oursPath = new Path(`${filePath}~ours`);
			const oursContent = await readOptional(fp, repPath.join(oursPath));
			if (oursContent !== undefined) {
				const theirsPath = new Path(`${filePath}~theirs`);
				const theirsContent = await fp.read(repPath.join(theirsPath));

				const isContentEqual = oursContent === theirsContent;
				const commonFileContent = isContentEqual
					? oursContent
					: markDifferences(oursContent, theirsContent, "ours", "theirs");

				await fp.write(repPath.join(new Path(filePath)), commonFileContent);
				await fp.delete(repPath.join(oursPath));
				await fp.delete(repPath.join(theirsPath));

				if (isContentEqual) {
					filesToAdd.push(new Path(filePath));
					return;
				}
			}
		}
		const path = new Path(convertedStatus.path);
		const absolutePath = repPath.join(path);
		let fileExists: boolean;
		if (haveConflictWithFileDelete(convertedStatus.status)) {
			const content = await readOptional(fp, absolutePath);
			fileExists = content !== undefined;
			if (content !== undefined && MergeConflictParser.containsConflict(content)) {
				if (!("base" in r))
					return { ancestor: r.ancestor, ours: convertedStatus.path, theirs: convertedStatus.path };
				return r;
			}
		} else {
			fileExists = await fp.exists(absolutePath);
		}
		if (!fileExists) {
			if (
				convertedStatus.status === GitMergeStatus.AddedByThem ||
				convertedStatus.status === GitMergeStatus.DeletedByUs
			) {
				const content =
					"base" in r
						? await readFrozenSide(conflictManifest, r.incoming)
						: await gitCommands.showFileContent(path, theirsBranchHashOrStash);
				await fp.write(absolutePath, content);
			} else if (
				convertedStatus.status === GitMergeStatus.AddedByUs ||
				convertedStatus.status === GitMergeStatus.DeletedByThem
			) {
				const content =
					"base" in r
						? await readFrozenSide(conflictManifest, r.mine)
						: await gitCommands.showFileContent(path, currentHash);
				await fp.write(absolutePath, content);
			}
		}
		return r;
	});

	const result: MergeResult = [];

	for (const r of promiseResult) result.push(await r);
	if (filesToAdd.length) await gitCommands.add(filesToAdd, true);

	return result.filter(Boolean);
};

export default fixMerge;
