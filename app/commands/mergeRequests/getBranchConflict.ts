import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import Path from "@core/FileProvider/Path/Path";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import type { TreeReadScope } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import convertScopeToCommitScope from "@ext/git/core/ScopedCatalogs/convertScopeToCommitScope";

export type BranchConflict = {
	path: string;
	/** The file on the current branch; `null` where the branch has deleted it. */
	mine: string | null;
	/** The file on the branch it conflicts with; `null` where that branch has deleted it. */
	incoming: string | null;
};

/** Both versions of a file `findConflictingBranches` reported, to put side by side. */
const getBranchConflict: Command<{ catalogName: string; path: string; branch: string }, BranchConflict | null> =
	Command.create({
		path: "mergeRequests/getBranchConflict",

		kind: ResponseKind.json,

		middlewares: [new AuthorizeMiddleware()],

		async do({ catalogName, path, branch }) {
			const catalog = await this._app.wm.current().getContextlessCatalog(catalogName);
			const gvc = catalog?.repo?.gvc;
			if (!gvc) return null;

			const read = async (scope: TreeReadScope) => {
				try {
					return Buffer.from(await gvc.readFile(new Path(path), scope)).toString("utf8");
				} catch (e) {
					if (e instanceof LibGit2Error && e.code === GitErrorCode.FileNotFoundError) return null;
					throw e;
				}
			};

			const theirs = await convertScopeToCommitScope({ reference: branch }, gvc);
			const [mine, incoming] = await Promise.all([read("HEAD"), read(theirs)]);
			return { path, mine, incoming };
		},

		params(_, q) {
			return { catalogName: q.catalogName, path: q.path, branch: q.branch };
		},
	});

export default getBranchConflict;
