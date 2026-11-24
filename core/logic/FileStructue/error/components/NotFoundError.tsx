import Path from "@core/FileProvider/Path/Path";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import FetchService from "@core-ui/ApiServices/FetchService";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { defaultRefreshPage } from "@core-ui/utils/initGlobalFuncs";
import { ErrorDialog } from "@ext/errorHandlers/client/components/ErrorDialog";
import t from "@ext/localization/locale/translate";
import type BranchData from "@ext/VersionControl/model/branch/BranchData";
import type { GetErrorComponentProps } from "../../../../extensions/errorHandlers/logic/GetErrorComponent";
import { useRouter } from "../../../Api/useRouter";

export interface ArticleNotFoundDialogProps {
	onRefresh: () => void;
	onCancel: () => void;
}

/** Split out from the wiring below so it renders without the catalog store and router. */
export const ArticleNotFoundDialog = ({ onCancel, onRefresh }: ArticleNotFoundDialogProps) => (
	<ErrorDialog
		kind="user-action"
		onCancelClick={onCancel}
		primaryButton={{ text: t("refresh"), onClick: onRefresh }}
		secondaryButton={{ text: t("close"), onClick: onCancel }}
		title={t("article.error.not-found.title")}
	>
		{t("article.error.not-found.body")}
	</ErrorDialog>
);

const ArticleNotFoundErrorComponent = (args: GetErrorComponentProps) => {
	const router = useRouter();
	const catalogLinkPath = useCatalogPropsStore((state) => state.data?.link.pathname);
	const apiUrlCreator = useApiUrlCreator();

	const onRefresh = async () => {
		const res = await FetchService.fetch<BranchData>(apiUrlCreator.getCurrentBranch({ cached: false }));
		if (!res.ok) return;
		const branch = (await res.json())?.name;
		const path = RouterPathProvider.updatePathnameData(new Path(catalogLinkPath), {
			refname: branch,
		});
		void router.pushPath(path.value);
		args.onCancelClick();
		defaultRefreshPage();
	};

	return <ArticleNotFoundDialog onCancel={args.onCancelClick} onRefresh={onRefresh} />;
};

export default ArticleNotFoundErrorComponent;
