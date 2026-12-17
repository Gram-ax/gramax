import { getExecutingEnvironment } from "@app/resolveModule/env";
import { getWebhookSourceData } from "@core/AutoPull/AutoPull";
import type Context from "@core/Context/Context";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import { getGitErrorCode, getReadableErrorText } from "@ext/git/core/GitCommands/errors/logic/getGitErrorText";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import type GitStorage from "@ext/git/core/GitStorage/GitStorage";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import type RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import t from "@ext/localization/locale/translate";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import getStorageNameByData from "@ext/storage/logic/utils/getStorageNameByData";
import type { CatalogSource, CloneCredentials, Workspace } from "@ext/workspace/Workspace";
import { TOOLS_BRANCH } from "../model/constants";
import type { FolderLease, default as ToolsRuntime } from "./ToolsRuntime";
import { type ToolsFailure, toolsFailure } from "./toolsErrorText";

const gesUrlOf = (workspace: Workspace): string | undefined => {
	const config = workspace.yaml().inner();
	return config.enterprise?.gesUrl || config.enterpriseCloud?.url;
};

const hostOf = (url: string | undefined): string | undefined => {
	try {
		return new URL(url).host;
	} catch {
		return undefined;
	}
};

const serverSourceName = (runtime: ToolsRuntime) => hostOf(gesUrlOf(runtime.workspace));
const hasServerCredentials = (sourceName: string) => !!getWebhookSourceData(sourceName, SourceType.gitLab);

const missingServerTokenFailure = (): ToolsFailure => ({
	message: t("workspace-tools.error-no-server-token"),
	code: "no-access",
});

export const probeServerSource = (runtime: ToolsRuntime): ToolsFailure | null => {
	const sourceName = serverSourceName(runtime);
	if (!sourceName) return { message: t("workspace-tools.error-no-server-source") };
	return hasServerCredentials(sourceName) ? null : missingServerTokenFailure();
};

const needsClone = async (runtime: ToolsRuntime): Promise<boolean> => {
	for (;;) {
		await runtime.reloadSettled();
		await runtime.cloneSettled();
		if (!runtime.repository) return false;
		if (runtime.isBusy()) continue;
		if (runtime.failedRecently()) return false;
		const onDisk = await runtime.read(() => runtime.isOnDisk(), null);
		// A reload or a clone may have begun while the folder was read: it answers instead.
		if (onDisk !== null && !runtime.isBusy()) return !onDisk;
	}
};

const clone = (
	runtime: ToolsRuntime,
	sourceName: string,
	sourceType: SourceType,
	credentials: CloneCredentials,
	quiet?: () => boolean,
	lease?: FolderLease,
) => {
	const { repository, workspace } = runtime;
	const source: CatalogSource = {
		sourceName,
		sourceType,
		group: repository.group,
		repositoryName: repository.name,
		branch: TOOLS_BRANCH,
	};
	return runtime.clone(
		() => workspace.cloneCatalog({ path: runtime.folder, name: repository.name, source, credentials }),
		quiet,
		lease,
	);
};

const userSource = (runtime: ToolsRuntime, rp: RepositoryProvider, ctx: Context) =>
	getEnterpriseSourceData(rp.getSourceDatas(ctx, runtime.workspace.path()), gesUrlOf(runtime.workspace));

const cloneForUser = async (
	runtime: ToolsRuntime,
	rp: RepositoryProvider,
	ctx: Context,
	lease?: FolderLease,
): Promise<void> => {
	const source = userSource(runtime, rp, ctx);
	runtime.sourceFound(!!source && !source.isInvalid);
	if (!source || source.isInvalid) return;

	const sourceName = getStorageNameByData(source);
	const signedOut = () => {
		const current = rp.getSourceData(ctx, sourceName);
		return !current || !!current.isInvalid;
	};
	await clone(runtime, sourceName, source.sourceType, { ctx }, signedOut, lease);
};

/** GES serves its repositories from its own host, and the server clones with its own token, as a webhook pulls. */
export const cloneOnServer = async (runtime: ToolsRuntime, lease?: FolderLease): Promise<void> => {
	const sourceName = serverSourceName(runtime);
	if (!sourceName) {
		runtime.failOnce("clone", t("workspace-tools.error-no-server-source"));
		return;
	}
	if (!hasServerCredentials(sourceName)) {
		runtime.failOnce("clone", missingServerTokenFailure());
		return;
	}
	await clone(runtime, sourceName, SourceType.gitLab, { server: true }, undefined, lease);
};

export const cloneTools = (
	runtime: ToolsRuntime,
	rp: RepositoryProvider,
	ctx: Context,
	lease: FolderLease,
): Promise<void> =>
	getExecutingEnvironment() === "docportal" ? cloneOnServer(runtime, lease) : cloneForUser(runtime, rp, ctx, lease);

const LOCAL_FAILURES: GitErrorCode[] = [GitErrorCode.HealthcheckFailed, GitErrorCode.LocalRepositoryNotFoundError];

// libgit2 classes of failures inside `.git`: OS, reference, zlib, repository, config, odb, index, object, tree,
// FETCH_HEAD, filesystem. Core names a network failure of class OS by its words first, so it never gets here.
const LOCAL_CLASSES = [2, 4, 5, 6, 7, 9, 10, 11, 14, 21, 30];

const libGit2ErrorOf = (error: unknown): LibGit2Error | undefined => {
	if (error instanceof LibGit2Error) return error;
	const cause = (error as { cause?: unknown } | null)?.cause;
	return cause instanceof LibGit2Error ? cause : undefined;
};

/** Only a failure proven local lets a reload delete the folder: the delete is final, and a clone would likely fail. */
const isLocalFailure = (error: unknown, code: GitErrorCode | undefined): boolean => {
	if (code) return LOCAL_FAILURES.includes(code);
	const klass = libGit2ErrorOf(error)?.klass;
	return klass !== undefined && LOCAL_CLASSES.includes(klass);
};

// Refuses a reload whose clone would fail after the delete, offline or signed out; `null` lets it proceed. A folder
// with nothing to keep, a previous path's repository among them (its remote may be gone), is not probed.
export const probeTools = async (
	runtime: ToolsRuntime,
	rp: RepositoryProvider,
	ctx: Context,
): Promise<ToolsFailure | null> => {
	const isDocportal = getExecutingEnvironment() === "docportal";
	if (isDocportal) {
		const unavailable = probeServerSource(runtime);
		if (unavailable) return unavailable;
	} else {
		const source = userSource(runtime, rp, ctx);
		if (!source || source.isInvalid) return { message: t("storage-not-connected") };
	}

	const repo = runtime.entry()?.repo;
	const storage = repo?.storage as GitStorage | undefined;
	if (!storage || !repo.gvc || repo instanceof BrokenRepository || runtime.error?.kind === "mismatch") return null;
	if (!(await runtime.isOnDisk())) return null;

	const sourceName = await storage.getSourceName();
	const data = isDocportal
		? getWebhookSourceData(sourceName, await storage.getType())
		: rp.getSourceData<GitSourceData>(ctx, sourceName);
	if (!data || data.isInvalid)
		return isDocportal ? missingServerTokenFailure() : { message: t("storage-not-connected") };

	try {
		await storage.fetch(data, false, false);
		return null;
	} catch (e) {
		const code = getGitErrorCode(e);
		const isLocal = isLocalFailure(e, code);
		const text = getReadableErrorText(e, t("git.error.http.message"));
		addEvent("workspace-tools-probe-failed", Level.Important, {
			code,
			class: libGit2ErrorOf(e)?.klass,
			local: isLocal,
			error: text,
		});
		return isLocal ? null : toolsFailure(text, code);
	}
};

export const ensureForUser = async (runtime: ToolsRuntime, rp: RepositoryProvider, ctx: Context): Promise<void> => {
	if (await needsClone(runtime)) await cloneForUser(runtime, rp, ctx);
};

export const ensureOnServer = async (runtime: ToolsRuntime): Promise<void> => {
	if (await needsClone(runtime)) await cloneOnServer(runtime);
};

/** On the server a request only waits: a portal user must not make it clone with its token at will. */
export const ensureTools = async (runtime: ToolsRuntime, rp: RepositoryProvider, ctx: Context): Promise<void> => {
	if (getExecutingEnvironment() !== "docportal") return await ensureForUser(runtime, rp, ctx);
	await runtime.reloadSettled();
	await runtime.cloneSettled();
};
