import OnNetworkApiErrorService from "@ext/errorHandlers/client/OnNetworkApiErrorService";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import t from "@ext/localization/locale/translate";
import SelectStorageDataForm from "@ext/storage/components/SelectStorageDataForm";
import useInitStorage from "@ext/storage/logic/useInitStorage";
import { Dialog, DialogContent, DialogTrigger } from "@ui-kit/Dialog";
import { useState } from "react";

export const InitStorageForm = ({ onClose }: { onClose: () => void }) => {
	const initStorage = useInitStorage();

	const onSubmit = async (data: GitStorageData) => {
		const ok = await initStorage(data);
		onClose();
		return ok;
	};

	return (
		<OnNetworkApiErrorService.Provider callback={onClose}>
			<SelectStorageDataForm mode="init" onClose={onClose} onSubmit={onSubmit} title={t("connect-storage")} />
		</OnNetworkApiErrorService.Provider>
	);
};

const InitStorage = ({ trigger }: { trigger: JSX.Element }) => {
	const [isOpen, setIsOpen] = useState(false);

	return (
		<Dialog onOpenChange={setIsOpen} open={isOpen}>
			<DialogTrigger asChild>{trigger}</DialogTrigger>
			<DialogContent>
				<InitStorageForm onClose={() => setIsOpen(false)} />
			</DialogContent>
		</Dialog>
	);
};

export default InitStorage;
