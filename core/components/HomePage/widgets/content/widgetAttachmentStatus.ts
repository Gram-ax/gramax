import type { HomeStatus } from "@components/HomePage/TopMenu/homeStatus";
import type { ResourceStoreApi } from "@core-ui/ContextServices/ResourceService/store/ResourceStore.provider";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import t from "@ext/localization/locale/translate";
import { create } from "zustand";

type FailedAttachment = {
	store: ResourceStoreApi;
	workspacePath: string;
	key: string | symbol;
	retry: () => Promise<void>;
};

const useFailedAttachments = create<{ failed: FailedAttachment[]; retrying: string[] }>(() => ({
	failed: [],
	retrying: [],
}));

export const setWidgetAttachmentFailure = (
	store: ResourceStoreApi,
	workspacePath: string,
	key: FailedAttachment["key"],
	retry?: FailedAttachment["retry"],
) =>
	useFailedAttachments.setState(({ failed }) => {
		const previous = failed.find((entry) => entry.store === store && entry.key === key);
		if (retry) return previous ? {} : { failed: [...failed, { store, workspacePath, key, retry }] };
		return previous ? { failed: failed.filter((entry) => entry !== previous) } : {};
	});

export const clearWidgetAttachmentFailures = (store: ResourceStoreApi) =>
	useFailedAttachments.setState(({ failed }) => ({ failed: failed.filter((entry) => entry.store !== store) }));

const retryWidgetAttachments = async (workspacePath: string) => {
	const { failed, retrying } = useFailedAttachments.getState();
	if (retrying.includes(workspacePath)) return;
	useFailedAttachments.setState({ retrying: [...retrying, workspacePath] });
	try {
		await Promise.allSettled(
			failed.filter((entry) => entry.workspacePath === workspacePath).map(({ retry }) => retry()),
		);
	} finally {
		useFailedAttachments.setState((state) => ({
			retrying: state.retrying.filter((path) => path !== workspacePath),
		}));
	}
};

export const useWidgetAttachmentStatus = (): HomeStatus | null => {
	const path = WorkspaceService.current()?.path;
	const failed = useFailedAttachments((state) => state.failed.some((entry) => entry.workspacePath === path));
	const retrying = useFailedAttachments((state) => state.retrying.includes(path));
	if (retrying) return { kind: "loading", title: t("widget-attachments-retrying") };
	if (!failed) return null;
	return {
		kind: "warning",
		title: t("widget-attachments-unavailable"),
		retry: { label: t("widget-load-retry"), run: () => void retryWidgetAttachments(path) },
	};
};
