import { useRouter } from "@core/Api/useRouter";
import { RequestStatus, useApi } from "@core-ui/hooks/useApi";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { ErrorDialog } from "@ext/errorHandlers/client/components/ErrorDialog";
import { makeGitShareData } from "@ext/git/actions/Clone/logic/makeGitShareData";
import { useCloneRepo } from "@ext/git/actions/Clone/logic/useCloneRepo";
import { ErrorLine } from "@ext/git/actions/RepositoryBroken/TechnicalDetails";
import getUrlFromShareData from "@ext/git/core/GitPathnameHandler/clone/logic/getUrlFromShareData";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import t from "@ext/localization/locale/translate";
import useStorage from "@ext/storage/logic/utils/useStorage";
import { Dialog, DialogTrigger } from "@ui-kit/Dialog";
import { useMemo, useState } from "react";

export type RepositoryNotFullyClonedProps = {
	trigger: JSX.Element;
	error: Error;
};

export const RepositoryNotFullyCloned = ({ trigger, error }: RepositoryNotFullyClonedProps) => {
	const router = useRouter();
	const { name, link } = useCatalogPropsStore(
		(state) => ({ name: state.data?.name, link: state.data?.link.pathname }),
		"shallow",
	);

	const {
		call: removeCatalog,
		status: removeStatus,
		error: removeCatalogError,
	} = useApi({
		url: (api) => api.removeCatalog(),
		onDone: () => {
			setOpen(false);
			void router.pushPath("/");
		},
	});

	const source = useStorage();

	const url = useMemo(() => getUrlFromShareData(makeGitShareData(link)), [link]);

	const { startClone } = useCloneRepo({
		storageData: {
			name: name,
			url,
			source,
		} as GitStorageData,
		deleteIfExists: true,
		skipCheck: true,
		redirectOnClone: link,
		onStart: () => {
			setOpen(false);
			void router.pushPath("/");
		},
	});

	const isBusy = removeStatus === RequestStatus.Loading;

	const [open, setOpen] = useState(false);

	return (
		<Dialog onOpenChange={setOpen} open={open}>
			<DialogTrigger asChild>{trigger}</DialogTrigger>
			<ErrorDialog
				details={{ cause: error }}
				extraButtons={[
					{
						text: t("git.error.broken.clone-failed.delete.button"),
						onClick: removeCatalog,
						variant: "outline",
						disabled: isBusy,
						startIcon: isBusy ? "loader-circle" : undefined,
						iconClassName: isBusy ? "animate-spin" : "",
						confirm: {
							title: t("git.error.broken.clone-failed.title"),
							description: t("git.error.broken.clone-failed.delete.description"),
							status: "error",
						},
					},
				]}
				icon="circle-alert"
				primaryButton={{
					text: t("git.error.broken.clone-failed.clone.button"),
					onClick: startClone,
					autoFocus: true,
					disabled: isBusy,
					confirm: {
						title: t("git.error.broken.clone-failed.clone.title"),
						description: t("git.error.broken.clone-failed.clone.description"),
						status: "warning",
					},
				}}
				title={t("git.error.broken.clone-failed.title")}
			>
				<p>{t("git.error.broken.clone-failed.body")}</p>
				<ErrorLine error={removeCatalogError} />
			</ErrorDialog>
		</Dialog>
	);
};
