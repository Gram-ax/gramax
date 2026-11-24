import { getExecutingEnvironment, isServerMode } from "@app/resolveModule/env";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import { GitVersion } from "@ext/git/core/model/GitVersion";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import type { FileStatus } from "@ext/Watchers/model/FileStatus";
import { Command } from "../../types/Command";

/** Git's well-known empty tree — the stand-in "before" state of a root commit. */
const EMPTY_TREE_OID = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

const isRepositoryGone = (error: unknown): boolean => {
	const { props, cause } = (error ?? {}) as {
		props?: { errorCode?: string };
		cause?: { props?: { errorCode?: string } };
	};
	return (
		props?.errorCode === GitErrorCode.LocalRepositoryNotFoundError ||
		cause?.props?.errorCode === GitErrorCode.LocalRepositoryNotFoundError
	);
};

export type ClientGitStatus = {
	path: string;
	status: FileStatus;
};

const status: Command<{ ctx: Context; catalogName: string; commitOid?: string }, ClientGitStatus[]> = Command.create({
	path: "versionControl/statuses",

	kind: ResponseKind.json,

	async do({ catalogName, commitOid }) {
		const workspace = this._app.wm.current();
		const catalog = await workspace.getContextlessCatalog(catalogName);

		if (!catalog?.repo || catalog.repo instanceof BrokenRepository || catalog.repo.gvc === null) return [];

		if (commitOid) {
			const parentCommit = await catalog.repo.gvc.getParentCommitHash(new GitVersion(commitOid));
			const parentCommitOid = parentCommit?.toString();

			const diff = await catalog.repo.gvc.diff({
				// A root commit has no parent, and `getParentCommitHash` reports that as
				// `null`; passing `old: null` down to the diff rustCall makes serde
				// reject it ("invalid type: null, expected a string"). The empty tree stands in for
				// the missing parent, so every file the root commit introduced reads as added.
				compare: { type: "tree", new: commitOid, old: parentCommitOid ?? EMPTY_TREE_OID },
				renames: true,
				// The empty tree is not a commit, so it has no merge base with `commitOid`:
				// looking one up would fail instead of producing the diff.
				useMergeBase: !!parentCommitOid,
			});
			return diff.files.map((file) => ({
				path: catalog.basePath.join(file.path).value,
				status: file.status,
			}));
		}

		// DocPortal keeps bare clones: no working tree, so nothing to stage or report, and libgit2 refuses to
		// run a status on them. The branch panel asks for the local changes before it switches the branch.
		if (catalog.repo.isBare) return [];

		if (getExecutingEnvironment() !== "web" && !isServerMode()) await catalog.repo.gvc.add();

		// A folder replaced under the read (the workspace tools reload deletes it and clones it again) has no
		// changes to report; the next index-changing command asks again. Surfacing it opens "Repository not found".
		const changes = await catalog.repo.gvc.getChanges("index").catch((error) => {
			if (isRepositoryGone(error)) return [];
			throw error;
		});

		return changes.map((change) => ({
			path: catalog.basePath.join(change.path).value,
			status: change.status,
		}));
	},

	params(ctx, q) {
		return { ctx, catalogName: q.catalogName, commitOid: q.commitOid };
	},
});

export default status;
