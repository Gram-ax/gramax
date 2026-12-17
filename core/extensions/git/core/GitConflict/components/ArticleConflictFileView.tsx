import type { ConflictFileSide, FileConflict } from "@app/commands/versionControl/mergeConflict/getFileConflict";
import Path from "@core/FileProvider/Path/Path";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { getNoParentResource } from "@core-ui/ContextServices/ResourceService/utils/utils";
import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import { RequestStatus, useApi } from "@core-ui/hooks/useApi";
import useObjectUrl from "@core-ui/hooks/useObjectUrl";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import DateUtils from "@core-ui/utils/dateUtils";
import { IMG_FILE_TYPES } from "@ext/git/actions/Publish/model/consts";
import { type ConflictFileSideChoice, ConflictFileView } from "@ext/git/core/GitConflict/components/ConflictFileView";
import t, { getCurrentLanguage } from "@ext/localization/locale/translate";
import { addScopeToPath } from "@ext/versioning/addScopeToPath";
import { GitTreeScopeParser } from "@ext/versioning/GitTreeScopeParser";
import { Loader } from "@ui-kit/Loader";
import { useEffect, useState } from "react";

const formatDate = (timestamp: number) => {
	const dateObj = new Date(timestamp * 1000);
	if (Number.isNaN(dateObj.getTime())) return null;
	return DateUtils.getDateFormatter({ day: "numeric", month: "long" }, getCurrentLanguage()).format(dateObj);
};

const mimeForPath = (path: string) => {
	const ext = new Path(path).extension?.toLowerCase() ?? "";
	return MimeTypes[ext as keyof typeof MimeTypes] ?? (ext ? `image/${ext}` : undefined);
};

const useScopedConflictSideImage = (
	apiUrlCreator: ApiUrlCreator,
	side: ConflictFileSide | null,
	enabled: boolean,
): ConflictFileSide | null => {
	const { clear, setBlob, url } = useObjectUrl();
	const [status, setStatus] = useState<{ key: string; failed: boolean } | null>(null);
	const scopeName = side?.scope ? GitTreeScopeParser.toString(side.scope) : null;
	const catalogName =
		enabled && side?.path && scopeName && apiUrlCreator.catalogName
			? addScopeToPath(apiUrlCreator.catalogName, scopeName)
			: null;
	const requestKey = catalogName && side?.path ? `${side.oid}:${catalogName}:${side.path}` : null;

	useEffect(() => {
		if (!requestKey || !catalogName || !side?.path) {
			clear();
			setStatus(null);
			return;
		}
		const controller = new AbortController();
		clear();
		setStatus(null);

		void getNoParentResource(
			new Path(side.path),
			apiUrlCreator.fromNewArticlePath("", catalogName),
			controller.signal,
		).then((result) => {
			if (controller.signal.aborted) return;
			if (result.error || !result.buffer?.length) {
				setStatus({ failed: true, key: requestKey });
				return;
			}
			setBlob(new Blob([new Uint8Array(result.buffer)], { type: mimeForPath(side.path) }));
			setStatus({ failed: false, key: requestKey });
		});

		return () => controller.abort();
	}, [apiUrlCreator, catalogName, clear, requestKey, setBlob, side?.path]);

	if (!side || !requestKey) return side;
	if (status?.key !== requestKey) return { ...side, loading: true };
	return { ...side, imageUrl: status.failed ? undefined : (url ?? undefined), loading: false };
};

interface ArticleConflictFileViewProps {
	path: string;
	selectedSide?: ConflictFileSideChoice | null;
	onResolve?: (side: ConflictFileSideChoice) => void | Promise<void>;
}

const ArticleConflictFileView = ({ onResolve, path, selectedSide }: ArticleConflictFileViewProps) => {
	const apiUrlCreator = useApiUrlCreator();
	const { data, status } = useApi<FileConflict | null>({ auto: true, url: (api) => api.getFileConflict(path) });
	const [resolvingSide, setResolvingSide] = useState<ConflictFileSideChoice | null>(null);
	const ext = new Path(data?.path ?? path).extension?.toLowerCase() ?? "";
	const isImage = Boolean(ext && IMG_FILE_TYPES.includes(ext));
	const mine = useScopedConflictSideImage(apiUrlCreator, data?.mine ?? null, isImage);
	const incoming = useScopedConflictSideImage(apiUrlCreator, data?.incoming ?? null, isImage);

	const resolve = async (side: ConflictFileSideChoice) => {
		if (resolvingSide) return;
		if (onResolve) {
			await onResolve(side);
			return;
		}
		setResolvingSide(side);
		try {
			const res = await FetchService.fetch(apiUrlCreator.resolveFileConflict(path, side));
			if (res?.ok !== false) ArticleViewService.setDefaultView();
		} finally {
			setResolvingSide(null);
		}
	};

	if ((status === RequestStatus.Init || status === RequestStatus.Loading) && !data) {
		return (
			<div className="flex h-full w-full items-center justify-center p-4">
				<Loader size="lg" />
			</div>
		);
	}

	if (!data) {
		return (
			<div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center">
				<span className="font-medium text-primary-fg">{path}</span>
				<span className="text-sm text-secondary-fg">{t("diff.conflict.file-unavailable")}</span>
			</div>
		);
	}

	return (
		<ConflictFileView
			date={data.incomingCommit ? formatDate(data.incomingCommit.timestamp) : null}
			incoming={incoming}
			incomingCommit={data.incomingCommit}
			mine={mine}
			onResolve={resolve}
			path={data.path}
			resolvingSide={resolvingSide}
			selectedSide={selectedSide}
		/>
	);
};

export default ArticleConflictFileView;
