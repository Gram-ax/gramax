import { getClientDomain } from "@core/utils/getClientDomain";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { useMemo } from "react";
import { type ContentLinkTarget, parseContentLinkUrl, toReadOnlyTarget } from "./parseContentLinkUrl";

export const useContentLinkTarget = (): ((url: string) => ContentLinkTarget) => {
	const webEditorUrl = WorkspaceService.current()?.webEditorUrl;
	const { isReadOnly } = PageDataContextService.value.conf;
	return useMemo(() => {
		const origins = {
			locationOrigin: typeof window === "undefined" ? undefined : window.location.origin,
			webEditorOrigin: webEditorUrl ? getClientDomain(webEditorUrl) : undefined,
		};
		return (url: string) => {
			const target = parseContentLinkUrl(url, origins);
			return isReadOnly ? toReadOnlyTarget(target) : target;
		};
	}, [webEditorUrl, isReadOnly]);
};
