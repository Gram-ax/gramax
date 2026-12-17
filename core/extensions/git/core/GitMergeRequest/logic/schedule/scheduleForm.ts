import { fromWallClock, toWallClock } from "@core-ui/utils/dateUtils";
import type { ScheduleDto } from "@ext/enterprise/EnterpriseApi";

export const MAX_MESSAGE_LENGTH = 150;

export interface ScheduleFormValues {
	/** `null` while the date or the time is empty. */
	runAt: Date | null;
	message: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** A new schedule starts tomorrow at nine on the viewer's clock: publications go out at the start of a working day. */
export const defaultForm = (now: Date): ScheduleFormValues => ({
	runAt: fromWallClock(toWallClock(new Date(now.getTime() + DAY_MS), undefined).date, "09:00", undefined),
	message: "",
});

export const formOf = (schedule: ScheduleDto): ScheduleFormValues => ({
	runAt: new Date(schedule.runAt),
	message: schedule.message ?? "",
});

/** What is wrong with the moment, if anything. */
export const runAtError = (runAt: Date | null, now: Date): "empty-time" | "past-time" | null => {
	if (!runAt) return "empty-time";
	return runAt <= now ? "past-time" : null;
};
