import { useAvailableCatalogsStatus } from "@components/HomePage/AvailableCatalogs/useAvailableCatalogsStatus";
import { useWidgetAttachmentStatus } from "@components/HomePage/widgets/content/widgetAttachmentStatus";
import { useWorkspaceToolsStatus } from "@ext/workspaceTools/components";
import { HomeStatusPopover } from "./HomeStatusPopover";

/** The one status slot of the home top menu: what is loading and what failed, whoever reports it. */
export const HomeStatusIndicator = () => {
	const statuses = [useAvailableCatalogsStatus(), useWorkspaceToolsStatus(), useWidgetAttachmentStatus()].filter(
		(status) => status !== null,
	);
	return statuses.length ? <HomeStatusPopover statuses={statuses} /> : null;
};
