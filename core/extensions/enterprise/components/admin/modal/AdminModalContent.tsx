import { AdminNavigationProvider } from "@ext/enterprise/components/admin/contexts/AdminNavigationContext";
import { ConfigStorageStatusProvider } from "@ext/enterprise/components/admin/contexts/ConfigStorageStatusContext";
import { GuardProvider } from "@ext/enterprise/components/admin/contexts/GuardProvider";
import { SettingsProvider } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { useAdminGate } from "@ext/enterprise/components/admin/hooks/useAdminGate";
import { MainContent } from "@ext/enterprise/components/admin/modal/MainContent";
import { ModalCloseGuard } from "@ext/enterprise/components/admin/modal/ModalCloseGuard";
import ForbiddenPage from "@ext/enterprise/components/admin/pages/ForbiddenPage";
import { TabInitialLoader } from "@ext/enterprise/components/admin/ui-kit/TabInitialLoader";
import type EnterpriseService from "@ext/enterprise/EnterpriseService";
import type { AdminLink } from "@ext/enterprise/utils/adminLink";

interface AdminModalContentProps {
	token: string;
	enterpriseService: EnterpriseService;
	onRequestClose: () => void;
	guardedCloseRef: React.MutableRefObject<(() => void) | null>;
	link?: AdminLink;
	open: boolean;
	onDialogOpenChange: (next: boolean) => void;
}

export const AdminModalContent = (props: AdminModalContentProps) => {
	const { enterpriseService, token, onRequestClose, guardedCloseRef, link, open, onDialogOpenChange } = props;
	const { loading, forbidden } = useAdminGate({
		token,
		enterpriseService,
		onErrorPolicy: "forbid",
	});

	if (loading) return <TabInitialLoader />;
	if (forbidden) return <ForbiddenPage />;

	return (
		<AdminNavigationProvider>
			<GuardProvider>
				<ConfigStorageStatusProvider enterpriseService={enterpriseService} token={token}>
					<SettingsProvider enterpriseService={enterpriseService} token={token}>
						<ModalCloseGuard guardedCloseRef={guardedCloseRef} onRequestClose={onRequestClose}>
							<MainContent
								link={link}
								onClose={onRequestClose}
								onDialogOpenChange={onDialogOpenChange}
								open={open}
							/>
						</ModalCloseGuard>
					</SettingsProvider>
				</ConfigStorageStatusProvider>
			</GuardProvider>
		</AdminNavigationProvider>
	);
};
