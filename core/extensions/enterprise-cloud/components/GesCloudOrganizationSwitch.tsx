import resolveFrontendModule from "@app/resolveModule/frontend";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import type { OrganizationListItem } from "@ext/enterprise-cloud/GesCloudApi";
import { useGesCloudOrganizationStore } from "@ext/enterprise-cloud/ui-logic/stores/GesCloudOrganizationStore/GesCloudOrganizationStore.provider";
import t from "@ext/localization/locale/translate";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTriggerButton,
} from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { MenuItemInteractiveTemplate } from "@ui-kit/MenuItem";
import { type ComponentProps, useCallback, useState } from "react";
import { topMenuItemClassName } from "../../../components/HomePage/TopMenu/const";
import { classNames } from "../../../components/libs/classNames";
import isMobileService from "../../../ui-logic/ContextServices/isMobileService";
import type { CreateOrganizationFormModal } from "./CreateOrganizationFormModal";
import useSwitchOrganization from "./useSwitchOrganization";

interface OrganizationListProps {
	setDropdownOpen: (open: boolean) => void;
	organizations: OrganizationListItem[];
	isLoading: boolean;
	error: string | null;
	onOrganizationSelect: (organization: OrganizationListItem) => void;
	onInviteSelect: (invite: OrganizationListItem) => void;
}

const OrganizationList = ({
	setDropdownOpen,
	organizations,
	isLoading,
	error,
	onOrganizationSelect,
	onInviteSelect,
}: OrganizationListProps) => {
	if (isLoading) {
		return (
			<DropdownMenuItem disabled>
				<Icon icon="loader" />
				{t("enterprise-cloud.organization.loading")}
			</DropdownMenuItem>
		);
	}

	if (error) {
		return (
			<DropdownMenuItem disabled>
				<Icon icon="alert-circle" />
				{t("enterprise-cloud.organization.error-loading")}
			</DropdownMenuItem>
		);
	}

	return (
		<>
			{organizations.map((item) => (
				<DropdownMenuItem
					data-qa="qa-clickable"
					key={`${item.type}-${item.organizationInfo.id}`}
					onClick={() => {
						if (item.type === "invite") {
							onInviteSelect(item);
							return;
						}
						if (item.organizationInfo.current) return;
						setDropdownOpen(false);
						onOrganizationSelect(item);
					}}
				>
					<MenuItemInteractiveTemplate
						icon="building"
						isSelected={item.type === "organization" ? item.organizationInfo.current : false}
						text={item.organizationInfo.name}
					/>
				</DropdownMenuItem>
			))}
		</>
	);
};

interface SwitchWorkspaceTriggerProps {
	currentOrganization?: OrganizationListItem;
	isLoading: boolean;
}

const SwitchWorkspaceTrigger = ({ currentOrganization, isLoading }: SwitchWorkspaceTriggerProps) => {
	const isMobile = isMobileService.value;

	return isMobile ? (
		<DropdownMenuTriggerButton
			className={classNames("relative aspect-square p-2", {}, [topMenuItemClassName])}
			data-qa="qa-clickable"
			data-testid="switch-workspace"
			size="lg"
			variant="ghost"
		>
			<Icon icon="building" />
		</DropdownMenuTriggerButton>
	) : (
		<DropdownMenuTriggerButton
			className={classNames("relative pl-3 pr-2", {}, [topMenuItemClassName])}
			data-qa="qa-clickable"
			data-testid="switch-workspace"
			variant="ghost"
		>
			<Icon icon="building" />
			{isLoading || !currentOrganization ? <Icon icon="loader" /> : currentOrganization.organizationInfo.name}
			<Icon icon="chevrons-up-down" />
		</DropdownMenuTriggerButton>
	);
};

export const GesCloudSwitchOrganization = () => {
	const [dropdownOpen, setDropdownOpen] = useState(false);
	const { organizations, isLoading, error, upsertOrganization } = useGesCloudOrganizationStore((state) => ({
		organizations: state.organizations,
		isLoading: state.isLoading,
		error: state.error,
		upsertOrganization: state.upsertOrganization,
	}));

	const currentOrganization = organizations.find(
		(org) => org.type === "organization" && org.organizationInfo.current,
	);

	const { environment } = usePlatform();
	const { switchOrganization, isSwitching } = useSwitchOrganization({ showRefusalModal: true });

	const onOrganizationSelect = useCallback(
		(organization: OrganizationListItem) => void switchOrganization(organization),
		[switchOrganization],
	);

	const onInviteSelect = useCallback(
		async (invite: OrganizationListItem) => {
			if (invite.type !== "invite") return;

			if (environment === "tauri") {
				const isAccepted = await resolveFrontendModule("gesCloudAcceptInvite")(invite.redirectUrl);
				if (isAccepted) onOrganizationSelect(invite);
			} else window.location.href = invite.redirectUrl;
		},
		[onOrganizationSelect, environment],
	);

	const handleOrganizationCreated = useCallback(
		(organization: OrganizationListItem) => {
			upsertOrganization(organization);
			void switchOrganization(organization);
		},
		[upsertOrganization, switchOrganization],
	);

	const openCreateOrganizationModal = useCallback(() => {
		setDropdownOpen(false);
		ModalToOpenService.setValue<ComponentProps<typeof CreateOrganizationFormModal>>(
			ModalToOpen.CreateOrganizationFormModal,
			{
				onClose: () => ModalToOpenService.resetValue(),
				onOrganizationCreated: handleOrganizationCreated,
			},
		);
	}, [handleOrganizationCreated]);

	return (
		<DropdownMenu onOpenChange={setDropdownOpen} open={dropdownOpen}>
			<SwitchWorkspaceTrigger currentOrganization={currentOrganization} isLoading={isLoading || isSwitching} />
			<DropdownMenuContent align="start">
				<DropdownMenuGroup>
					<OrganizationList
						error={error}
						isLoading={isLoading}
						onInviteSelect={onInviteSelect}
						onOrganizationSelect={onOrganizationSelect}
						organizations={organizations}
						setDropdownOpen={setDropdownOpen}
					/>
				</DropdownMenuGroup>
				<DropdownMenuSeparator />
				<DropdownMenuGroup>
					<DropdownMenuItem
						data-qa="qa-clickable"
						disabled={isLoading || isSwitching || Boolean(error)}
						onClick={openCreateOrganizationModal}
					>
						<Icon icon="plus" />
						{t("enterprise-cloud.create-organization.menu-item")}
					</DropdownMenuItem>
				</DropdownMenuGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
};
