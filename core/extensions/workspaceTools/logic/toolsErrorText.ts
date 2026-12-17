import { getExecutingEnvironment } from "@app/resolveModule/env";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import t from "@ext/localization/locale/translate";
import type { ToolsErrorCode } from "../model/types";

/** Failures the user cannot fix alone, nor a reload: git's own words for them tell nothing of what to do. */
const NO_ACCESS: GitErrorCode[] = [GitErrorCode.NotAuthorizedError, GitErrorCode.RemoteRepositoryNotFoundError];
const NETWORK: GitErrorCode[] = [GitErrorCode.NetworkConntectionError, GitErrorCode.NetworkTimeoutError];

export type ToolsFailure = { message: string; code?: ToolsErrorCode; details?: string };

export const toolsFailure = (
	text: string,
	code: GitErrorCode | undefined,
	isServer = getExecutingEnvironment() === "docportal",
): ToolsFailure => {
	if (code && NO_ACCESS.includes(code)) {
		return {
			message: t(isServer ? "workspace-tools.error-server-no-access" : "workspace-tools.error-no-access"),
			code: "no-access",
		};
	}
	if (code && NETWORK.includes(code)) return { message: t("workspace-tools.error-network"), code: "network" };
	return { message: t("workspace-tools.error-unexpected"), details: text };
};
