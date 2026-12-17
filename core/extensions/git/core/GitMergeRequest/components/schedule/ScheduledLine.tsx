import type { TimeZone } from "@core-ui/utils/dateUtils";
import type { ScheduleDto } from "@ext/enterprise/EnterpriseApi";
import { scheduledAt } from "@ext/git/core/GitMergeRequest/logic/schedule/scheduleTime";
import t from "@ext/localization/locale/translate";
import { translateTemplate } from "@ext/localization/locale/translateTemplate";
import { Alert, AlertButton, AlertDescription, AlertIcon, AlertTitle } from "@ui-kit/Alert";
import { ConfirmPopover } from "@ui-kit/ConfirmPopover";
import { InlineCode } from "@ui-kit/InlineCode";
import { ScheduleServerTime } from "./ScheduleServerTime";

export const ScheduledLine = ({
	branch,
	schedule,
	serverTimeZone,
	canManage,
	onEdit,
	onCancel,
}: {
	branch: string;
	schedule: ScheduleDto;
	serverTimeZone: TimeZone;
	canManage: boolean;
	onEdit: () => void;
	onCancel: () => Promise<void>;
}) => {
	const runAt = new Date(schedule.runAt);
	const when = scheduledAt(runAt);
	return (
		<div className="shrink-0 px-2">
			<Alert
				aria-label={t("git.merge-requests.schedule.title")}
				className="min-w-0"
				data-qa="schedule-line"
				role="region"
				status="info"
			>
				<AlertIcon icon="clock" />
				<AlertTitle>{t("git.merge-requests.schedule.title")}</AlertTitle>
				<AlertDescription className="flex flex-col gap-1">
					<span className="tabular-nums">{t("git.merge-requests.schedule.scheduled-at", { when })}</span>
					<ScheduleServerTime at={runAt} serverTimeZone={serverTimeZone} />
				</AlertDescription>
				{canManage && (
					<div className="col-start-2 flex justify-end gap-3">
						<AlertButton onClick={onEdit}>{t("git.merge-requests.schedule.edit")}</AlertButton>
						<ConfirmPopover
							cancelText={t("git.merge-requests.schedule.cancel-confirm.keep")}
							confirmText={t("git.merge-requests.schedule.cancel-confirm.confirm")}
							description={translateTemplate("git.merge-requests.schedule.cancel-confirm.body", {
								branch: <InlineCode>{branch}</InlineCode>,
								when,
							})}
							icon="alert-circle"
							onConfirm={onCancel}
							status="warning"
							title={t("git.merge-requests.schedule.cancel-confirm.title")}
						>
							<AlertButton>{t("git.merge-requests.schedule.cancel")}</AlertButton>
						</ConfirmPopover>
					</div>
				)}
			</Alert>
		</div>
	);
};
