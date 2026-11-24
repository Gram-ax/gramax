import DateUtils from "@core-ui/utils/dateUtils";
import { getCurrentLanguage } from "@ext/localization/locale/translate";

type BillingDateFormat = "long" | "short" | "day-month";

const formatOptions: Record<BillingDateFormat, Intl.DateTimeFormatOptions> = {
	long: { year: "numeric", month: "long", day: "numeric" },
	short: { year: "numeric", month: "short", day: "numeric" },
	"day-month": { month: "long", day: "numeric" },
};

export const formatBillingDate = (date: string, format: BillingDateFormat) =>
	DateUtils.getDateFormatter(formatOptions[format], getCurrentLanguage()).format(new Date(date));
