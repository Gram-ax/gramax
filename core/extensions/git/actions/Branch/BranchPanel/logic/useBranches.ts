/** biome-ignore-all lint/correctness/useExhaustiveDependencies: apiUrlCreator changes on workspace switch */
import FetchService from "@core-ui/ApiServices/FetchService";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import BranchUpdaterService, {
	type OnBranchUpdateListener,
} from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import OnBranchUpdateCaller from "@ext/git/actions/Branch/BranchUpdaterService/model/OnBranchUpdateCaller";
import type ClientGitBranchData from "@ext/git/actions/Branch/model/ClientGitBranchData";
import SyncService from "@ext/git/actions/Sync/logic/SyncService";
import { useCallback, useEffect, useState } from "react";

export const useBranches = () => {
	const apiUrlCreator = useApiUrlCreator();
	const [branches, setBranches] = useState<ClientGitBranchData[]>(null);

	const refresh = useCallback(async () => {
		const response = await FetchService.fetch<ClientGitBranchData[]>(
			apiUrlCreator.getVersionControlResetBranchesUrl(),
		);
		if (!response.ok) return;
		setBranches(await response.json());
	}, [apiUrlCreator]);

	useEffect(() => {
		void refresh();

		const onBranchUpdate: OnBranchUpdateListener = (_, caller) => {
			if (caller === OnBranchUpdateCaller.Publish) return refresh();
		};
		BranchUpdaterService.addListener(onBranchUpdate);
		// A sync brings branches others created, merged or deleted.
		const syncFinished = SyncService.events.on("finish", () => refresh());
		return () => {
			BranchUpdaterService.removeListener(onBranchUpdate);
			SyncService.events.off(syncFinished);
		};
	}, [refresh]);

	return { branches: branches ?? [], isLoading: !branches, refresh };
};
