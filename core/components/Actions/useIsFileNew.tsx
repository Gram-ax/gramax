import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import FetchService from "@core-ui/ApiServices/FetchService";
import PageDataContext from "@core-ui/ContextServices/PageDataContext";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import BranchUpdaterService from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import OnBranchUpdateCaller from "@ext/git/actions/Branch/BranchUpdaterService/model/OnBranchUpdateCaller";
import type { GitStatus } from "@ext/git/core/GitWatcher/model/GitStatus";
import useHasRemoteStorage from "@ext/storage/logic/utils/useHasRemoteStorage";
import { useIsStorageConnected } from "@ext/storage/logic/utils/useStorage";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { useCallback, useEffect, useState } from "react";

const useIsFileNew = (item: ClientArticleProps) => {
	const { isReadOnly } = PageDataContext.value.conf;
	const apiUrlCreator = useApiUrlCreator();

	const hasRemoteStorage = useHasRemoteStorage();
	const isStorageConnected = useIsStorageConnected();

	const [isFileNew, setIsFileNew] = useState(false);

	const getIsFileNew = useCallback(async () => {
		const res = await FetchService.fetch<GitStatus>(apiUrlCreator.getVersionControlFileStatus(item.ref.path));
		const gitStatus = await res.json();
		setIsFileNew(!gitStatus || gitStatus.status === FileStatus.new);
	}, [apiUrlCreator, item.ref.path]);

	useEffect(() => {
		if (!hasRemoteStorage || !isStorageConnected || isReadOnly || !item?.logicPath) return;
		void getIsFileNew();
	}, [item?.logicPath, hasRemoteStorage, isStorageConnected, isReadOnly, getIsFileNew]);

	useEffect(() => {
		const handler = async (_, caller: OnBranchUpdateCaller) => {
			if (caller !== OnBranchUpdateCaller.Publish) return;
			await getIsFileNew();
		};
		BranchUpdaterService.addListener(handler);
		return () => BranchUpdaterService.removeListener(handler);
	}, [getIsFileNew]);

	return isFileNew;
};

export default useIsFileNew;
