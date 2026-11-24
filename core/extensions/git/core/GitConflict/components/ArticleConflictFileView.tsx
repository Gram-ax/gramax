import type { FileConflict } from "@app/commands/versionControl/mergeConflict/getFileConflict";
import FetchService from "@core-ui/ApiServices/FetchService";
import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import { useApi } from "@core-ui/hooks/useApi";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import DateUtils from "@core-ui/utils/dateUtils";
import { type ConflictFileSideChoice, ConflictFileView } from "@ext/git/core/GitConflict/components/ConflictFileView";

const formatDate = (timestamp: number) => {
	const formatted = DateUtils.formatDate(new Date(timestamp * 1000).toISOString(), {
		day: "numeric",
		month: "long",
	});
	return formatted === "Invalid Date" ? null : formatted;
};

const ArticleConflictFileView = ({ path }: { path: string }) => {
	const apiUrlCreator = useApiUrlCreator();
	const { data } = useApi<FileConflict | null>({ auto: true, url: (api) => api.getFileConflict(path) });

	const resolve = async (side: ConflictFileSideChoice) => {
		await FetchService.fetch(apiUrlCreator.resolveFileConflict(path, side));
		ArticleViewService.setDefaultView();
	};

	if (!data) return null;

	return (
		<ConflictFileView
			date={data.incomingCommit ? formatDate(data.incomingCommit.timestamp) : null}
			incoming={data.incoming}
			incomingCommit={data.incomingCommit}
			mine={data.mine}
			onResolve={resolve}
			path={data.path}
		/>
	);
};

export default ArticleConflictFileView;
