import { useGesCloudOrganizationStore } from "./GesCloudOrganizationStore.provider";

export const useIsCurrentOrganizationOwner = (): boolean =>
	useGesCloudOrganizationStore((state) =>
		state.organizations.some(
			(item) => item.type === "organization" && item.organizationInfo.current && item.organizationInfo.isOwner,
		),
	);
