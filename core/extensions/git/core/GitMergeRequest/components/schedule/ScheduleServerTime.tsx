import type { TimeZone } from "@core-ui/utils/dateUtils";
import { serverTime } from "@ext/git/core/GitMergeRequest/logic/schedule/scheduleTime";
import { Description } from "@ui-kit/Description";

export const ScheduleServerTime = ({ at, serverTimeZone }: { at: Date | null; serverTimeZone: TimeZone }) => {
	const text = serverTime(at, serverTimeZone);
	return text ? (
		<Description data-qa="schedule-server-time" size="xs">
			{text}
		</Description>
	) : null;
};
