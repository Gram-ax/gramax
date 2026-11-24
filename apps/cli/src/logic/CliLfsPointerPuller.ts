import { hasNativeGit } from "@app/resolveModule/rustcall/cli";
import type MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import type Path from "@core/FileProvider/Path/Path";
import { isLikelyLfsPointer } from "@core/GitLfs/logic/isLikelyLfsPointer";
import { resolveLfsPullTarget } from "@core/GitLfs/logic/resolveLfsPullTarget";
import { getGitErrorCode } from "@ext/git/core/GitCommands/errors/logic/getGitErrorText";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import type GitCommands from "@ext/git/core/GitCommands/GitCommands";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import type { LfsPointerPuller } from "@ext/static/logic/LfsPointerPuller";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import CliUserError from "./CliUserError";

/** Read from the environment only: a token in `gramax.config.yaml` would end up in the repository. */
export const LFS_TOKEN_ENV = "LFS_TOKEN";

const sourceData = (): GitSourceData => ({
	sourceType: SourceType.git,
	domain: "",
	userName: "gramax-cli",
	userEmail: "",
	token: process.env[LFS_TOKEN_ENV] ?? "",
});

/**
 * Pulls through the native git module, which a single-site build otherwise does without: a clone without
 * git-lfs or with `GIT_LFS_SKIP_SMUDGE=1`, or a version whose objects `git clone` never fetched.
 */
export default class CliLfsPointerPuller implements LfsPointerPuller {
	constructor(
		private _wfp: MountFileProvider,
		private _git: GitCommands,
	) {}

	/** The real content of `path`, whose read gave the pointer `pointer`. Throws when it cannot be had. */
	async pull(path: Path, pointer: Buffer): Promise<Buffer> {
		// A version is read from its git tree, and its object only has to reach `.git/lfs`; a file of the
		// working tree is checked out again, as `git lfs pull` does.
		const target = resolveLfsPullTarget(this._wfp, path) ?? { path: this._git.repoPath.subDirectory(path) };
		const fetchHint = target.scope ? "git lfs fetch --all" : "git lfs pull";
		const fail = (reason: string, hint = `Выполните ${fetchHint} перед сборкой.`) =>
			new CliUserError(`Не удалось скачать LFS-файл ${path.value} (${oidOf(pointer)}): ${reason}.\n${hint}`);

		if (!hasNativeGit())
			throw fail("в этой установке нет git -- не загружается нативный модуль gramax-core-native");

		try {
			await this._git.pullLfsObjects(sourceData(), [target.path], !target.scope, 0, target.scope);
		} catch (error) {
			// A git error appends the call's arguments to its message; the reason is what precedes them.
			const reason = (error as Error).message.split("\nArgs:")[0].trim().replace(/\.$/, "");
			if (getGitErrorCode(error) === GitErrorCode.NotAuthorizedError || /access denied/i.test(reason))
				throw fail(
					"нет доступа к хранилищу LFS",
					`Проверьте токен в ${LFS_TOKEN_ENV} или выполните ${fetchHint} перед сборкой.`,
				);
			throw fail(reason);
		}

		const content = await this._wfp.readAsBinary(path);
		if (!content || isLikelyLfsPointer(content)) throw fail("хранилище LFS не отдало объект");
		return content;
	}
}

const oidOf = (pointer: Buffer) => {
	const oid = /oid sha256:([0-9a-f]+)/.exec(pointer.toString())?.[1] ?? "";
	return `sha256:${oid.slice(0, 6)}…`;
};
