import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";
import type { HomeLayoutEditScope } from "@ext/workspace/layout/homeLayoutTypes";

export const WORKSPACE_LAYOUT_CHANGED = "workspace-layout-changed";

export default class WorkspaceLayoutChanged extends DefaultError {
	constructor(scope: HomeLayoutEditScope) {
		super(
			t(`workspace-layout-changed.${scope}`),
			undefined,
			{ errorCode: WORKSPACE_LAYOUT_CHANGED, logCause: false, showCause: false },
			true,
			t("workspace-layout-changed.title"),
		);
	}
}
