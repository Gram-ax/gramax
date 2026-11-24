import { useRouter } from "@core/Api/useRouter";
import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import type SideBarData from "@ext/git/actions/Publish/model/SideBarData";
import ArticleDiffModeView from "@ext/git/core/Diff/components/ArticleDiffModeView";
import LoadingWithDiffBottomBar from "@ext/git/core/Diff/components/LoadingWithDiffBottomBar";
import useFetchDiffData from "@ext/git/core/Diff/logic/hooks/useFetchDiffData";
import type { TreeReadScope } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import type { DiffItemContentData } from "@ext/git/core/GitDiffItemCreator/DiffItemContent/DiffItemContent";
import t from "@ext/localization/locale/translate";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { useEffect, useRef, useState } from "react";

const ProviderArticleDiffView = ({
	entry,
	scope,
	oldScope,
}: {
	entry: SideBarData;
	scope: TreeReadScope;
	oldScope: TreeReadScope;
}) => {
	const { filePath, status, title } = entry.data;
	const { path } = useRouter();
	const initialPath = useRef(path);
	useEffect(() => {
		if (initialPath.current !== path) ArticleViewService.setDefaultView();
	}, [path]);
	const fetchDiff = useFetchDiffData({
		isAdded: status === FileStatus.new,
		isDeleted: status === FileStatus.delete,
		scope,
		oldScope,
		newPath: filePath.path,
		oldPath: filePath.oldPath,
	});
	const [diff, setDiff] = useState<{ newData: DiffItemContentData; oldData: DiffItemContentData }>();

	useEffect(() => {
		let active = true;
		void fetchDiff(false).then(
			(data) => {
				if (active) setDiff(data);
			},
			(error) => {
				if (active)
					ErrorConfirmService.notify(new DefaultError(null, error, { errorCode: ErrorCode.CommandFailed }));
			},
		);
		return () => {
			active = false;
		};
	}, [fetchDiff]);

	if (!diff) return <LoadingWithDiffBottomBar />;
	if ((!diff.newData && status !== FileStatus.delete) || (!diff.oldData && status !== FileStatus.new))
		return <p role="alert">{t("error")}</p>;

	return (
		<section aria-label={title} className="h-full">
			<ArticleDiffModeView
				articlePath={filePath.path}
				changeType={status}
				newContent={diff.newData?.content}
				newEditTree={diff.newData?.editTree}
				newScope={scope}
				oldArticlePath={filePath.oldPath}
				oldContent={diff.oldData?.content}
				oldEditTree={diff.oldData?.editTree}
				oldScope={oldScope}
				readOnly
				standalone
			/>
		</section>
	);
};

export default ProviderArticleDiffView;
