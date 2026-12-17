import DateUtils, { offsetLabel, type TimeZone, toWallClock, zoneOffset } from "@core-ui/utils/dateUtils";
import t from "@ext/localization/locale/translate";

const TIME: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };
const DATE_TIME: Intl.DateTimeFormatOptions = { year: "numeric", month: "numeric", day: "numeric", ...TIME };

export const scheduledAt = (at: Date) => DateUtils.formatDate(at, DATE_TIME);

export const serverTime = (at: Date | null, serverTimeZone: TimeZone): string | null => {
	if (!at || !serverTimeZone || zoneOffset(at, serverTimeZone) === zoneOffset(at, undefined)) return null;
	const sameDay = toWallClock(at, undefined).date === toWallClock(at, serverTimeZone).date;
	const shown = sameDay ? TIME : { day: "numeric" as const, month: "numeric" as const, ...TIME };
	return t("git.merge-requests.schedule.server-time", {
		value: DateUtils.formatDate(at, { ...shown, timeZone: serverTimeZone }),
		zone: offsetLabel(zoneOffset(at, serverTimeZone)),
	});
};
