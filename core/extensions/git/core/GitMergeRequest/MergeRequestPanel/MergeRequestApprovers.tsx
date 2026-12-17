import Approver from "@ext/git/core/GitMergeRequest/components/Approval/Approver";
import type { ApprovalSignature } from "@ext/git/core/GitMergeRequest/model/MergeRequest";
import t from "@ext/localization/locale/translate";
import { useReviewerComments } from "@ext/markdown/elements/comment/edit/logic/stores/CommentsStore";
import { MergeRequestSectionTitle } from "./MergeRequestSectionTitle";

export const MergeRequestApprovers = ({
	approvers,
	pathnames,
}: {
	approvers: ApprovalSignature[];
	pathnames: string[];
}) => {
	const comments = useReviewerComments({ authors: approvers, pathnames });
	const approvedCount = approvers.filter((approver) => approver.approvedAt).length;

	return (
		<div className="px-2">
			<MergeRequestSectionTitle
				aside={
					<span>
						{approvedCount}/{approvers.length}
					</span>
				}
				className="mb-1"
			>
				{t("git.merge-requests.approvers")}
			</MergeRequestSectionTitle>
			{approvers.length ? (
				approvers.map((approver) => (
					<Approver approver={approver} comments={comments[approver.email]?.total} key={approver.email} />
				))
			) : (
				<span className="text-sm text-muted">{t("git.merge-requests.no-approvers")}</span>
			)}
		</div>
	);
};
