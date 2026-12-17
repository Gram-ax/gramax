import type { HomeStatus } from "@components/HomePage/TopMenu/homeStatus";
import { useAfterDelay } from "@core-ui/hooks/useAfterDelay";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import t from "@ext/localization/locale/translate";
import { useOnlyReloading, useToolsEnabled, useToolsLoading } from "../store/useWorkspaceToolsStore";
import { useUpdateFailure } from "./useUnseenError";

/** A workspace switch loads the tools in well under this; the status is for the load that does not end soon. */
export const LOADING_STATUS_DELAY_MS = 1000;

export const useWorkspaceToolsStatus = (): HomeStatus | null => {
	const { isDocportal } = usePlatform();
	const enabled = useToolsEnabled();
	const loading = useToolsLoading();
	// A reload is asked for by the user, who wants to see it run at once.
	const onlyReloading = useOnlyReloading();
	const showLoading = useAfterDelay(loading, onlyReloading ? 0 : LOADING_STATUS_DELAY_MS);
	const failure = useUpdateFailure();

	if (!enabled) return null;
	if (showLoading)
		return {
			kind: "loading",
			title: t(onlyReloading ? "workspace-tools.reload.in-progress" : "workspace-tools.loading"),
		};
	if (!failure || loading) return null;

	const code = failure.code ?? "other";
	const reasonKey = isDocportal && code === "no-access" ? "server-no-access" : code;
	const actionKey = isDocportal && code !== "network" ? (`server-${code}` as const) : code;
	return {
		kind: "warning",
		title: t("workspace-tools.update-failed.title"),
		text: `${t(`workspace-tools.update-failed.${reasonKey}`)} ${t("workspace-tools.update-failed.shown")}`,
		hint: t(`workspace-tools.update-failed.action.${actionKey}`),
	};
};
