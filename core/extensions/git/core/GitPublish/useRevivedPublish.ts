import catalogSubject from "@core/Operations/catalogSubject";
import { useGlobalSyncCount } from "@core-ui/ContextServices/SyncCount/useSyncCount";
import Workspace from "@core-ui/ContextServices/Workspace";
import { useOperationsStore } from "@core-ui/Operations/useOperation";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { extractCatalogName } from "@core-ui/utils/extractCatalogName";
import BranchUpdaterService from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import OnBranchUpdateCaller from "@ext/git/actions/Branch/BranchUpdaterService/model/OnBranchUpdateCaller";
import { PublishEmitter } from "@ext/git/actions/Publish/logic/PublishEmitter";
import watchRevivedPublish from "@ext/git/core/GitPublish/logic/watchRevivedPublish";
import { useEffect, useRef } from "react";

/** Ends a publish found going after the window was reloaded the way the publish of this window ends. */
const useRevivedPublish = (): void => {
	const store = useOperationsStore();
	const catalogName = useCatalogPropsStore((state) => extractCatalogName(state.data?.name));
	const subject = catalogSubject(Workspace.current()?.path, catalogName);

	const apiUrlCreator = useApiUrlCreator();
	const { fetchSyncCounts } = useGlobalSyncCount();
	const latest = useRef({ apiUrlCreator, fetchSyncCounts });
	latest.current = { apiUrlCreator, fetchSyncCounts };

	useEffect(() => {
		const isPublishedHere = () => PublishEmitter.isPublishing(catalogName);

		return watchRevivedPublish(store, { subject, isPublishedHere }, async (operation) => {
			const { apiUrlCreator, fetchSyncCounts } = latest.current;
			await PublishEmitter.settle(apiUrlCreator, operation);
			void BranchUpdaterService.updateBranch(apiUrlCreator, OnBranchUpdateCaller.Publish);
			void fetchSyncCounts(false);
		});
	}, [store, subject, catalogName]);
};

export default useRevivedPublish;
