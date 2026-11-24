import isSameEmail from "@core/utils/isSameEmail";
import FetchService from "@core-ui/ApiServices/FetchService";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import BranchUpdaterService from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import OnBranchUpdateCaller from "@ext/git/actions/Branch/BranchUpdaterService/model/OnBranchUpdateCaller";
import type { ApprovalSignature } from "@ext/git/core/GitMergeRequest/model/MergeRequest";
import useStorage from "@ext/storage/logic/utils/useStorage";
import { useCallback } from "react";

export const useApproval = ({ approver }: { approver: ApprovalSignature }) => {
	const getApiUrlCreator = useGetApiUrlCreator();
	const storage = useStorage();

	const setApprove = useCallback(
		async (approve: boolean) => {
			const apiUrlCreator = getApiUrlCreator();
			await FetchService.fetch(apiUrlCreator.setMergeRequestApproval(approve));
			void BranchUpdaterService.updateBranch(apiUrlCreator, OnBranchUpdateCaller.MergeRequest);
		},
		[getApiUrlCreator],
	);

	return {
		setApprove,
		canSetApprove: !!storage && isSameEmail(approver.email, storage.userEmail),
	};
};
