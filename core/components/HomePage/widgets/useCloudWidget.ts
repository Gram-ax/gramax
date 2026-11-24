import FetchService from "@core-ui/ApiServices/FetchService";
import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { widgetRequest } from "@ext/enterprise-cloud/widgetRequests";
import type { WidgetLayoutItem } from "@ext/workspace/WorkspaceConfig";
import { useEffect, useState } from "react";
import { useHomepageLayoutStore } from "../store/homepageLayoutStore";

export const useCloudWidget = (widget: WidgetLayoutItem) => {
	const workspace = WorkspaceService.current();
	const api = useApiUrlCreator();
	const [attempt, setAttempt] = useState(0);
	const [failed, setFailed] = useState(false);
	const missing = widget.widget === "content" ? !widget.props.document : widget.props.html === undefined;
	const needed = Boolean(workspace?.enterpriseCloud?.url && widget.hash && missing);
	const { id, hash } = widget;
	const path = workspace?.path;
	// biome-ignore lint/correctness/useExhaustiveDependencies: retry starts a new load even when the version is unchanged
	useEffect(() => {
		if (!needed) return;
		const controller = new AbortController();
		setFailed(false);
		void widgetRequest(async (signal) => {
			const response = await FetchService.fetch<WidgetLayoutItem>(
				api.getCloudWidgetContent(path, id, hash),
				undefined,
				MimeTypes.json,
				Method.POST,
				false,
				undefined,
				signal,
			);
			if (!response.ok) throw new Error("Widget unavailable");
			const loaded = await response.json();
			if (!loaded || loaded.id !== id || loaded.hash !== hash) throw new Error("Widget version changed");
			if (!controller.signal.aborted) useHomepageLayoutStore.getState().attachCloudWidget(path, loaded);
		}, controller.signal).catch(() => {
			if (!controller.signal.aborted) setFailed(true);
		});
		return () => controller.abort();
	}, [needed, api, path, id, hash, attempt]);
	return { loading: needed && !failed, failed: needed && failed, retry: () => setAttempt((value) => value + 1) };
};
