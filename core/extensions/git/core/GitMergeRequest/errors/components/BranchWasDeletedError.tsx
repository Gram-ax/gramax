import ArticleUpdaterService from "@components/Article/ArticleUpdater/ArticleUpdaterService";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { ErrorDialog, Paragraphs } from "@ext/errorHandlers/client/components/ErrorDialog";
import BranchUpdaterService from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import t from "@ext/localization/locale/translate";
import type { GetErrorComponentProps } from "../../../../../errorHandlers/logic/GetErrorComponent";

const BranchWasDeletedErrorComponent = ({ onCancelClick }: GetErrorComponentProps) => {
	const apiUrlCreator = useApiUrlCreator();

	const onOk = () => {
		void BranchUpdaterService.updateBranch(apiUrlCreator);
		void ArticleUpdaterService.update(apiUrlCreator);
		onCancelClick();
	};

	return (
		<ErrorDialog
			kind="notice"
			onCancelClick={onCancelClick}
			primaryButton={{ text: t("close"), onClick: onOk }}
			title={t("git.branch.error.has-been-deleted.title")}
		>
			<Paragraphs nodes={t("git.branch.error.has-been-deleted.body")} />
		</ErrorDialog>
	);
};

export default BranchWasDeletedErrorComponent;
