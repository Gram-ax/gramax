import { parsePathCandidates } from "@ext/enterprise/pathname/parsePathCandidates";
import { getLinkOrganization } from "@ext/enterprise-cloud/logic/GesCloudUrl/GesCloudUrlUtils";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";

export const getLinkOrganizationToSwitch = async (
	linkHost: string,
	splittedPath: string[],
	wm: WorkspaceManager,
): Promise<string | null> => {
	const gesCloudUrl = (await wm.maybeCurrent()?.config())?.enterpriseCloud?.url;
	const [pathnameData] = parsePathCandidates(splittedPath);
	if (!gesCloudUrl || pathnameData.sourceName || !pathnameData.group) return null;

	const linkOrganization = getLinkOrganization(linkHost, gesCloudUrl, pathnameData.group);
	return linkOrganization?.needsSwitch ? linkOrganization.organizationId : null;
};
