import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import t from "@ext/localization/locale/translate";
import type { ToolsErrorCode } from "../model/types";

/** Failures the user cannot fix alone, nor a reload: git's own words for them tell nothing of what to do. */
const NO_ACCESS: GitErrorCode[] = [GitErrorCode.NotAuthorizedError, GitErrorCode.RemoteRepositoryNotFoundError];
const NETWORK: GitErrorCode[] = [GitErrorCode.NetworkConntectionError, GitErrorCode.NetworkTimeoutError];

export type ToolsFailure = { message: string; code?: ToolsErrorCode };

export const toolsFailure = (text: string, code: GitErrorCode | undefined): ToolsFailure => {
	if (code && NO_ACCESS.includes(code)) return { message: t("workspace-tools.error-no-access"), code: "no-access" };
	if (code && NETWORK.includes(code)) return { message: text, code: "network" };
	return { message: text };
};
