import { usePlatform } from "@core-ui/hooks/usePlatform";
import OnNetworkApiErrorService from "@ext/errorHandlers/client/OnNetworkApiErrorService";
import { useCloneRepo } from "@ext/git/actions/Clone/logic/useCloneRepo";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import type StorageData from "@ext/storage/models/StorageData";
import { Dialog, DialogContent, DialogTrigger } from "@ui-kit/Dialog";
import { useState } from "react";
import SelectStorageDataForm from "../../../../storage/components/SelectStorageDataForm";

interface CloneModalProps {
	title?: string;
	description?: string;
	trigger?: JSX.Element;
	selectedStorage?: string;
	branchFor?: (repo: GitStorageData) => string | undefined;
	onSubmit?: (storageData: StorageData) => void;
	onClose?: (started?: GitStorageData) => void;
}

const CloneModal = ({ trigger, onClose, selectedStorage, branchFor, onSubmit, ...props }: CloneModalProps) => {
	const [isOpen, setIsOpen] = useState(!trigger);
	const { isDocportal, isTauri, isWeb } = usePlatform();

	const { startClone } = useCloneRepo({
		skipCheck: true,
		isBare: isDocportal,
		onError: () => {
			refreshPage();
		},
		onStart: () => {
			refreshPage();
		},
	});

	const closeForm = (started?: GitStorageData) => {
		setIsOpen(false);
		onClose?.(started);
	};

	const handleSubmit = async (storageData: GitStorageData) => {
		const started = await startClone({
			storageData,
			branch: branchFor?.(storageData),
			skipLfsPull: isWeb || isTauri,
		});
		onSubmit?.(storageData);
		closeForm(started ? storageData : undefined);
	};

	const onOpenChange = (open: boolean) => {
		setIsOpen(open);
		if (!open) closeForm();
	};

	return (
		<Dialog onOpenChange={onOpenChange} open={isOpen}>
			{trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
			<DialogContent>
				<OnNetworkApiErrorService.Provider callback={() => closeForm()}>
					<SelectStorageDataForm
						{...props}
						onClose={() => closeForm()}
						onSubmit={handleSubmit}
						selectedStorage={selectedStorage}
					/>
				</OnNetworkApiErrorService.Provider>
			</DialogContent>
		</Dialog>
	);
};

export default CloneModal;
