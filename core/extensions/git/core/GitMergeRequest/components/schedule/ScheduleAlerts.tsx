import LucideIcon from "@components/Atoms/Icon/LucideIcon";
import type { ScheduleDto } from "@ext/enterprise/EnterpriseApi";
import { scheduledAt } from "@ext/git/core/GitMergeRequest/logic/schedule/scheduleTime";
import { useScheduleConflict } from "@ext/git/core/GitMergeRequest/logic/schedule/useScheduleConflict";
import { useMergeRequestStore } from "@ext/git/core/GitMergeRequest/logic/store/MergeRequestStore";
import t from "@ext/localization/locale/translate";
import { tCode, translateTemplate } from "@ext/localization/locale/translateTemplate";
import { Alert, AlertButton, AlertDescription, AlertIcon, AlertTitle } from "@ui-kit/Alert";
import { Collapsible, CollapsibleContent } from "@ui-kit/Collapsible";
import { InlineCode } from "@ui-kit/InlineCode";
import { useState } from "react";

export const ScheduleConflictAlert = ({ planned }: { planned: boolean }) => {
	const conflict = useScheduleConflict();
	const mainBranch = useMergeRequestStore((state) => state.mainBranch);
	const [expanded, setExpanded] = useState(false);
	if (!conflict) return null;
	const { plan } = conflict;
	return (
		<div className="px-2">
			<Collapsible asChild onOpenChange={setExpanded} open={expanded}>
				<Alert className="min-w-0" data-qa="schedule-conflict" focus="high" status="warning">
					<AlertIcon icon="triangle-alert" />
					<AlertTitle>
						{plan
							? t("git.merge-requests.schedule.conflict.plan-title")
							: tCode("git.merge-requests.schedule.conflict.main-title", { main: mainBranch })}
					</AlertTitle>
					{plan && (
						<AlertDescription>
							{translateTemplate("git.merge-requests.schedule.conflict.plan-summary", {
								branch: <InlineCode>{plan.sourceBranch}</InlineCode>,
								when: scheduledAt(new Date(plan.runAt)),
								author: plan.author,
							})}
						</AlertDescription>
					)}
					<AlertButton
						aria-expanded={expanded}
						endIcon={LucideIcon(expanded ? "chevron-up" : "chevron-down")}
						onClick={() => setExpanded(!expanded)}
						type="button"
					>
						{t(expanded ? "hide" : "more")}
					</AlertButton>
					<CollapsibleContent className="col-start-2">
						<AlertDescription>
							{plan
								? tCode("git.merge-requests.schedule.conflict.plan", {
										branch: plan.sourceBranch,
										main: mainBranch,
									})
								: tCode(`git.merge-requests.schedule.conflict.${planned ? "main-planned" : "main"}`, {
										main: mainBranch,
									})}
						</AlertDescription>
					</CollapsibleContent>
				</Alert>
			</Collapsible>
		</div>
	);
};

const FAILURES = [
	"not-approved",
	"no-access",
	"branch-changed",
	"conflict",
	"need-rebase",
	"pipeline",
	"discussions",
	"gitlab-rules",
	"no-rights",
	"timeout",
	"late",
	"gitlab-unavailable",
] as const;
type Failure = (typeof FAILURES)[number];
const isFailure = (result: string | null): result is Failure => FAILURES.includes(result as Failure);

/** Why the server did not publish the request at its time, in the author's words. */
export const ScheduleFailedAlert = ({ schedule }: { schedule: ScheduleDto }) => {
	const reason = isFailure(schedule.result) ? schedule.result : "gitlab-rules";
	return (
		<div className="px-2">
			<Alert className="min-w-0" data-qa="schedule-failed" focus="high" status="warning">
				<AlertIcon icon="triangle-alert" />
				<AlertTitle>{t("git.merge-requests.schedule.failed.title")}</AlertTitle>
				<AlertDescription>{t(`git.merge-requests.schedule.failed.${reason}`)}</AlertDescription>
			</Alert>
		</div>
	);
};
