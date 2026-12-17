import type { SwitchOrganizationCommandResult } from "@app/commands/enterpriseCloud/switchOrganization";
import { useRouter } from "@core/Api/useRouter";
import FetchService from "@core-ui/ApiServices/FetchService";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import type { OrganizationListItem } from "@ext/enterprise-cloud/GesCloudApi";
import initEnterpriseCloud from "@ext/enterprise-cloud/utils/initEnterpriseCloud";
import { type ComponentProps, useCallback, useRef, useState } from "react";
import { isOrganizationSwitchRefusal, type OrganizationSwitchRefusalModal } from "./OrganizationSwitchRefusalModal";

/** `failed`: the error is already shown to the user; `skipped`: another switch is in flight. */
export type SwitchOrganizationResult = SwitchOrganizationCommandResult | "failed" | "skipped";

export interface UseSwitchOrganizationOptions {
	showRefusalModal?: boolean;
}

/** A pick made while a switch is in flight is dropped: two overlapping switches remove each other's workspace. */
const useSwitchOrganization = ({ showRefusalModal = false }: UseSwitchOrganizationOptions = {}) => {
	const { environment } = usePlatform();
	const getApiUrlCreator = useGetApiUrlCreator();
	const router = useRouter();
	const switchingRef = useRef(false);
	const [isSwitching, setIsSwitching] = useState(false);

	const switchOrganization = useCallback(
		async (organization: OrganizationListItem, onSwitched?: () => void): Promise<SwitchOrganizationResult> => {
			const apiUrlCreator = getApiUrlCreator();
			if (switchingRef.current) return "skipped";
			switchingRef.current = true;
			setIsSwitching(true);
			try {
				const res = await FetchService.fetch<SwitchOrganizationCommandResult>(
					apiUrlCreator.switchGesCloudOrganization(
						organization.organizationInfo.redirectUrl,
						organization.organizationInfo.id,
					),
				);
				if (!res.ok) return "failed";

				const result = await res.json();
				if (result !== "switched") {
					if (showRefusalModal && isOrganizationSwitchRefusal(result)) {
						ModalToOpenService.setValue<ComponentProps<typeof OrganizationSwitchRefusalModal>>(
							ModalToOpen.GesCloudOrganizationSwitchRefusal,
							{ reason: result, onClose: () => ModalToOpenService.resetValue() },
						);
					}
					return result;
				}

				onSwitched?.();
				if (environment === "tauri") await initEnterpriseCloud(router, apiUrlCreator);
				return "switched";
			} finally {
				switchingRef.current = false;
				setIsSwitching(false);
			}
		},
		[environment, router, getApiUrlCreator, showRefusalModal],
	);

	return { switchOrganization, isSwitching };
};

export default useSwitchOrganization;
