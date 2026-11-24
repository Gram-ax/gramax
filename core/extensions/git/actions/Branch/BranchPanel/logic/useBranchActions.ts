/** biome-ignore-all lint/correctness/useExhaustiveDependencies: apiUrlCreator changes on workspace switch */
import ArticleUpdaterService from "@components/Article/ArticleUpdater/ArticleUpdaterService";
import { useRouter } from "@core/Api/useRouter";
import FetchService from "@core-ui/ApiServices/FetchService";
import GitIndexService from "@core-ui/ContextServices/GitIndexService";
import { useDeferApi } from "@core-ui/hooks/useApi";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import BranchUpdaterService from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import OnBranchUpdateCaller from "@ext/git/actions/Branch/BranchUpdaterService/model/OnBranchUpdateCaller";
import tryOpenMergeConflict from "@ext/git/actions/MergeConflictHandler/logic/tryOpenMergeConflict";
import type MergeData from "@ext/git/actions/MergeConflictHandler/model/MergeData";
import t from "@ext/localization/locale/translate";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { toast } from "@ui-kit/Toast";
import { useCallback, useState } from "react";
import { useBranchCheckout } from "./useBranchCheckout";

type BranchActionsCallbacks = {
	onSwitched: () => Promise<void> | void;
	onCreated: () => Promise<void> | void;
};

export const useBranchActions = ({ onSwitched, onCreated }: BranchActionsCallbacks) => {
	const apiUrlCreator = useApiUrlCreator();
	const router = useRouter();
	const [isProcessing, setIsProcessing] = useState(false);
	const index = GitIndexService.getStatus();
	const hasConflict = Array.from(index.values()).some((status) => status === FileStatus.conflict);
	const { checkoutBranch, checkoutDialog } = useBranchCheckout();
	const { call: getMergeData } = useDeferApi<MergeData>({ url: (api) => api.getMergeData() });

	// The conflict belongs to an operation that holds the stash, the frozen sides and the index of this
	// branch. The index stops calling a file conflicted once its text is decided, while the merge itself
	// is still waiting to be published, so the operation is asked as well.
	const refuseMidConflict = useCallback(async () => {
		if (!hasConflict && (await getMergeData())?.ok !== false) return false;
		toast(t("git.publish.catalog-has-conflicts"), { status: "error" });
		return true;
	}, [getMergeData, hasConflict]);

	const switchBranch = useCallback(
		async (branchName: string) => {
			if (await refuseMidConflict()) return;

			setIsProcessing(true);
			try {
				const response = await checkoutBranch(branchName);
				if (!response?.ok) return;

				await router.pushPath(await response.text());
				await BranchUpdaterService.updateBranch(apiUrlCreator);
				await ArticleUpdaterService.update(apiUrlCreator);
				await onSwitched();

				tryOpenMergeConflict({ mergeData: await getMergeData() });
			} finally {
				setIsProcessing(false);
			}
		},
		[apiUrlCreator, checkoutBranch, getMergeData, refuseMidConflict, onSwitched, router],
	);

	const createBranch = useCallback(
		async (branchName: string) => {
			if (await refuseMidConflict()) return;
			setIsProcessing(true);
			try {
				const response = await FetchService.fetch(
					apiUrlCreator.getVersionControlCreateNewBranchUrl(branchName),
				);
				if (!response.ok) return;

				await BranchUpdaterService.updateBranch(apiUrlCreator, OnBranchUpdateCaller.CheckoutToNewCreatedBranch);
				await onCreated();
			} finally {
				setIsProcessing(false);
			}
		},
		[apiUrlCreator, onCreated, refuseMidConflict],
	);

	return { switchBranch, createBranch, isProcessing, checkoutDialog };
};
