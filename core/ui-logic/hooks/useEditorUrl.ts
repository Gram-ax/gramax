import { getClientDomain } from "@core/utils/getClientDomain";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { useSetting } from "@ext/settings/logic/hooks";
import { usePlatform } from "./usePlatform";

export const useEditorUrl = (): string => {
	const { isWeb, isTauri } = usePlatform();
	const workspace = WorkspaceService.current();
	const [endpoint] = useSetting("services.web-editor.endpoint");
	return getClientDomain(isTauri ? endpoint : isWeb ? workspace?.webEditorUrl : undefined);
};
