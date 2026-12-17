import ArticleUpdaterService from "@components/Article/ArticleUpdater/ArticleUpdaterService";
import isSameEmail from "@core/utils/isSameEmail";
import FetchService from "@core-ui/ApiServices/FetchService";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import BranchUpdaterService from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import type { MergeRequestStatus } from "@ext/git/core/GitMergeRequest/components/Elements/Status";
import { cancelScheduleFirst, refreshBeforeAction } from "@ext/git/core/GitMergeRequest/logic/schedule/scheduleActions";
import { useScheduleClient } from "@ext/git/core/GitMergeRequest/logic/schedule/scheduleClient";
import type { MergeRequest } from "@ext/git/core/GitMergeRequest/model/MergeRequest";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { ConfirmPopover } from "@ui-kit/ConfirmPopover";
import { Loader } from "@ui-kit/Loader";
import { DisabledReason } from "@ui-kit/Tooltip";
import { useState } from "react";

export type MergeButtonProps = {
	mergeRequest: MergeRequest;
	status: MergeRequestStatus;
	hasConflicts: boolean;
};

const useIsMergeAvailable = ({ mergeRequest, status, hasConflicts }: MergeButtonProps) => {
	const pageProps = PageDataContextService.value;

	if (status === "draft") return { disabled: true, reason: t("git.merge-requests.disable-button-reason.draft") };
	if (status === "in-progress")
		return { disabled: true, reason: t("git.merge-requests.disable-button-reason.not-approved") };
	if (status === "approved" && hasConflicts)
		return { disabled: true, reason: t("git.merge-requests.disable-button-reason.has-conflicts") };

	if (!isSameEmail(mergeRequest.creator.email, pageProps.user.info?.mail))
		return { disabled: true, reason: t("git.merge-requests.disable-button-reason.not-author") };

	return { disabled: false, reason: null };
};

const getBodyKey = (squash: boolean, deleteAfterMerge: boolean) => {
	if (squash) {
		return deleteAfterMerge
			? "git.merge-requests.confirm.body.squash-delete-branch-comment"
			: "git.merge-requests.confirm.body.squash-comment";
	}
	return deleteAfterMerge
		? "git.merge-requests.confirm.body.delete-branch-after-merge"
		: "git.merge-requests.confirm.body.not-delete-branch-after-merge";
};

const MergeConfirmDescription = ({ mergeRequest }: { mergeRequest: MergeRequest }) => {
	const bodyHtml = t(getBodyKey(mergeRequest.options?.squash, mergeRequest.options?.deleteAfterMerge))
		.replaceAll("{{sourceBranch}}", mergeRequest.sourceBranchRef)
		.replaceAll("{{targetBranch}}", mergeRequest.targetBranchRef);

	// biome-ignore lint/style/useNamingConvention: expected
	return <span className="article !bg-transparent" dangerouslySetInnerHTML={{ __html: bodyHtml }} />;
};

const useMerge = (mergeRequest: MergeRequest) => {
	const apiUrlCreator = useApiUrlCreator();
	const scheduleClient = useScheduleClient();
	const [isMerging, setIsMerging] = useState(false);

	const merge = async () => {
		setIsMerging(true);
		try {
			// Validated first: a merge that cannot go must not cost the request its plan.
			const res = await FetchService.fetch(apiUrlCreator.validateMerge());
			if (!res.ok) return;
			if (!(await refreshBeforeAction(mergeRequest, "merge"))) return;
			if (!(await cancelScheduleFirst(scheduleClient, mergeRequest))) return;

			await FetchService.fetch(apiUrlCreator.mergeRequestMerge(false));
			await BranchUpdaterService.updateBranch(apiUrlCreator);
			await ArticleUpdaterService.update(apiUrlCreator);
		} finally {
			setIsMerging(false);
		}
	};

	return { merge, isMerging };
};

const MergeButton = ({ mergeRequest, status, hasConflicts }: MergeButtonProps) => {
	const { disabled, reason } = useIsMergeAvailable({ mergeRequest, status, hasConflicts });
	const { merge, isMerging } = useMerge(mergeRequest);

	const button = (
		<Button className="w-full" disabled={disabled || isMerging} size="md" variant="primary">
			{isMerging && <Loader size="sm" />}
			{t("git.merge.branches")}
		</Button>
	);

	// A natively disabled button gets no hover: the reason would never show.
	if (disabled) return <DisabledReason reason={reason}>{button}</DisabledReason>;

	return (
		<ConfirmPopover
			confirmText={t("git.merge.merge")}
			description={<MergeConfirmDescription mergeRequest={mergeRequest} />}
			icon="alert-circle"
			onConfirm={merge}
			status="warning"
			title={t("git.merge-requests.confirm.title")}
		>
			{button}
		</ConfirmPopover>
	);
};

export default MergeButton;
