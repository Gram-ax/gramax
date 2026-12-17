import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { GesConnectStorage } from "@ext/enterprise/components/Catalog/GesConnectStorage";
import { GesCloudConnectStorage } from "@ext/enterprise-cloud/components/Catalog/ConnectStorage";
import useHasRemoteStorage from "@ext/storage/logic/utils/useHasRemoteStorage";
import { Dialog, DialogContent, DialogTrigger } from "@ui-kit/Dialog";
import { type ReactNode, useState } from "react";
import { InitSourceContent } from "../../storage/components/InitSource";
import { InitStorageForm } from "../../storage/components/InitStorage";

export type ConnectStorageTrigger = (props: {
	isLoading: boolean;
	disabled: boolean;
	onClick?: () => void;
}) => JSX.Element;

export const ConnectStorageDialog = ({
	open,
	onOpenChange,
	children,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	children?: ReactNode;
}) => {
	const hasRemoteStorage = useHasRemoteStorage();
	const [openedWith, setOpenedWith] = useState<{ open: boolean; opensSource: boolean }>({
		open,
		opensSource: hasRemoteStorage,
	});
	// The scenario is fixed when the dialog opens: connecting a storage must not swap the form mid-flow.
	if (openedWith.open !== open)
		setOpenedWith({ open, opensSource: open ? hasRemoteStorage : openedWith.opensSource });
	const { opensSource } = openedWith;

	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			{children}
			<DialogContent data-modal-root={opensSource || undefined}>
				{opensSource ? (
					<InitSourceContent onClose={() => onOpenChange(false)} />
				) : (
					<InitStorageForm onClose={() => onOpenChange(false)} />
				)}
			</DialogContent>
		</Dialog>
	);
};

const DefaultConnectStorage = ({ trigger }: { trigger: ConnectStorageTrigger }) => {
	const [isOpen, setIsOpen] = useState(false);

	return (
		<ConnectStorageDialog onOpenChange={setIsOpen} open={isOpen}>
			<DialogTrigger asChild>{trigger({ isLoading: false, disabled: false })}</DialogTrigger>
		</ConnectStorageDialog>
	);
};

const ConnectStorage = ({ trigger }: { trigger: ConnectStorageTrigger }) => {
	const { conf } = PageDataContextService.value;
	const hasRemoteStorage = useHasRemoteStorage();
	if (conf.enterpriseCloud.url && conf.enterpriseCloud.enabled) return <GesCloudConnectStorage trigger={trigger} />;
	if (conf.enterprise.gesUrl && !hasRemoteStorage) return <GesConnectStorage trigger={trigger} />;
	return <DefaultConnectStorage trigger={trigger} />;
};

export default ConnectStorage;
