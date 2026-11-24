import { hasNativeGit } from "@app/resolveModule/rustcall/cli";
import type MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import type Path from "@core/FileProvider/Path/Path";
import { isLikelyLfsPointer, type LfsPointer } from "@core/GitLfs/logic/isLikelyLfsPointer";
import { type LfsPullTarget, resolveLfsPullTarget } from "@core/GitLfs/logic/resolveLfsPullTarget";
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
		const oid = oidOf(pointer);
		const target = await this._fetch(path, oid);
		const content = await this._wfp.readAsBinary(path);
		if (!content || isLikelyLfsPointer(content)) throw failure(target, path, oid, OBJECT_MISSING);
		return content;
	}

	async checkout(path: Path, pointer: LfsPointer): Promise<void> {
		const oid = shortOid(pointer.oid);
		const target = await this._fetch(path, oid);
		const { size } = await this._wfp.getStat(path);
		if (size !== pointer.size) throw failure(target, path, oid, OBJECT_MISSING);
	}

	async objectFile(path: Path): Promise<string | null> {
		const target = this._target(path);
		const object = await this._call(target, path, null, () =>
			this._git.lfsObjectFile(sourceData(), target.path, 0, target.scope),
		);
		return object?.path ?? null;
	}

	private async _fetch(path: Path, oid: string): Promise<LfsPullTarget> {
		const target = this._target(path);
		await this._call(target, path, oid, () =>
			this._git.pullLfsObjects(sourceData(), [target.path], !target.scope, 0, target.scope),
		);
		return target;
	}

	// A version is read from its git tree, and its object only has to reach `.git/lfs`; a file of the
	// working tree is checked out again, as `git lfs pull` does.
	private _target(path: Path): LfsPullTarget {
		return resolveLfsPullTarget(this._wfp, path) ?? { path: this._git.repoPath.subDirectory(path) };
	}

	private async _call<T>(target: LfsPullTarget, path: Path, oid: string | null, call: () => Promise<T>) {
		if (!hasNativeGit())
			throw failure(
				target,
				path,
				oid,
				"в этой установке нет Git -- не загружается нативный модуль gramax-core-native",
			);

		try {
			return await call();
		} catch (error) {
			// A git error appends the call's arguments to its message; the reason is what precedes them.
			const reason = (error as Error).message.split("\nArgs:")[0].trim().replace(/\.$/, "");
			if (getGitErrorCode(error) === GitErrorCode.NotAuthorizedError || /access denied/i.test(reason))
				throw failure(
					target,
					path,
					oid,
					"нет доступа к хранилищу LFS",
					`Проверьте токен в ${LFS_TOKEN_ENV} или выполните ${fetchHint(target)} перед сборкой.`,
				);
			throw failure(target, path, oid, reason);
		}
	}
}

const OBJECT_MISSING = "хранилище LFS не отдало объект";

const fetchHint = (target: LfsPullTarget) => (target.scope ? "git lfs fetch --all" : "git lfs pull");

const failure = (
	target: LfsPullTarget,
	path: Path,
	oid: string | null,
	reason: string,
	hint = `Выполните ${fetchHint(target)} перед сборкой.`,
) => new CliUserError(`Не удалось скачать LFS-файл ${path.value}${oid ? ` (${oid})` : ""}: ${reason}.\n${hint}`);

const shortOid = (oid: string) => `sha256:${oid.slice(0, 6)}…`;

const oidOf = (pointer: Buffer) => shortOid(/oid sha256:([0-9a-f]+)/.exec(pointer.toString())?.[1] ?? "");
