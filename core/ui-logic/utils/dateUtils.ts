import t, { getCurrentLanguage } from "@ext/localization/locale/translate";
import { getCachedSetting } from "@ext/settings/logic/cachedSettingsStore";
import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import type { DateRange } from "react-day-picker";

export type DateType = string | number | Date;

export const shortDateOptions: Intl.DateTimeFormatOptions = {
	day: "2-digit",
	month: "2-digit",
	year: "2-digit",
};

export enum DatePreset {
	Today = "today",
	Week = "7-days",
	Month = "30-days",
	AllTime = "all-time",
}

dayjs.extend(utc);
dayjs.extend(timezone);

/** A zone of the date and time: an IANA name, or `undefined` for the browser's own. */
export type TimeZone = string | undefined;

const inZone = (value: Date, timeZone: TimeZone) => (timeZone ? dayjs(value).tz(timeZone) : dayjs(value));

/** The date `YYYY-MM-DD` and time `HH:mm` the moment shows on the zone's clock. */
export const toWallClock = (value: Date, timeZone: TimeZone) => {
	const local = inZone(value, timeZone);
	return { date: local.format("YYYY-MM-DD"), time: local.format("HH:mm") };
};

/** The moment a date and time on the zone's clock name, or `null` while either is empty. */
export const fromWallClock = (date: string, time: string, timeZone: TimeZone): Date | null => {
	if (!date || !time) return null;
	const moment = timeZone ? dayjs.tz(`${date}T${time}`, timeZone) : dayjs(`${date}T${time}`);
	return moment.isValid() ? moment.toDate() : null;
};

/** Minutes the zone is ahead of UTC at that moment. */
export const zoneOffset = (value: Date, timeZone: TimeZone): number => inZone(value, timeZone).utcOffset();

/** `UTC+3`, `UTC-4:30`, `UTC`. */
export const offsetLabel = (minutes: number): string => {
	if (minutes === 0) return "UTC";
	const abs = Math.abs(minutes);
	const rest = abs % 60;
	return `UTC${minutes > 0 ? "+" : "-"}${Math.floor(abs / 60)}${rest ? `:${String(rest).padStart(2, "0")}` : ""}`;
};

const DateUtils = {
	getDateFormatter(options?: Intl.DateTimeFormatOptions, locale?: string) {
		return new Intl.DateTimeFormat(locale, options);
	},

	formatDate(date: DateType, options?: Intl.DateTimeFormatOptions): string {
		const dateObj = date instanceof Date ? date : new Date(date);
		if (Number.isNaN(dateObj.getTime())) return "Invalid Date";
		return DateUtils.getDateFormatter(options).format(dateObj);
	},

	getDatePlaceholder(options: Intl.DateTimeFormatOptions = shortDateOptions): string {
		const tokens = {
			day: t("date-placeholder.day"),
			month: t("date-placeholder.month"),
			year: t("date-placeholder.year"),
		};
		return DateUtils.getDateFormatter(options)
			.formatToParts(new Date(2006, 10, 22))
			.map(({ type, value }) => (type in tokens ? tokens[type].repeat(value.length) : value))
			.join("");
	},

	formatShortDateRange(range?: DateRange): string {
		if (range?.from && range?.to) {
			return `${DateUtils.formatDate(range.from, shortDateOptions)} — ${DateUtils.formatDate(range.to, shortDateOptions)}`;
		}
		const placeholder = DateUtils.getDatePlaceholder();
		return `${placeholder} — ${placeholder}`;
	},

	getDatePresets() {
		return Object.values(DatePreset);
	},

	getDatePresetRange(preset: DatePreset) {
		const now = new Date();
		now.setHours(0, 0, 0, 0);
		if (preset === DatePreset.Today) {
			const to = new Date(now);
			to.setHours(23, 59, 59, 999);
			return { from: now, to };
		}
		if (preset === DatePreset.Week) {
			const from = new Date(now);
			from.setDate(from.getDate() - 6);
			const to = new Date(now);
			to.setHours(23, 59, 59, 999);
			return { from, to };
		}
		if (preset === DatePreset.Month) {
			const from = new Date(now);
			from.setDate(from.getDate() - 29);
			const to = new Date(now);
			to.setHours(23, 59, 59, 999);
			return { from, to };
		}
		return { from: null, to: null };
	},

	detectPreset(range: DateRange) {
		if (!range?.from && !range?.to) return DatePreset.AllTime;
		if (!range?.from || !range?.to) return;
		const from = new Date(range.from);
		const to = new Date(range.to);
		from.setHours(0, 0, 0, 0);
		to.setHours(0, 0, 0, 0);
		const now = new Date();
		now.setHours(0, 0, 0, 0);
		const diffDays = Math.round((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
		const toIsToday = to.getTime() === now.getTime();
		if (toIsToday && from.getTime() === now.getTime()) return DatePreset.Today;
		if (toIsToday && diffDays === 6) return DatePreset.Week;
		if (toIsToday && diffDays === 29) return DatePreset.Month;
	},

	getDateViewModel(date: DateType): string {
		const dateObj = date instanceof Date ? date : new Date(date);
		if (Number.isNaN(dateObj.getTime())) return "Invalid Date";
		const parts = DateUtils.getDateFormatter(
			{
				year: "numeric",
				month: "long",
				day: "numeric",
				hour: "2-digit",
				minute: "2-digit",
				hourCycle: "h23",
			},
			getCurrentLanguage(),
		).formatToParts(dateObj);
		return t("date-time-format", Object.fromEntries(parts.map(({ type, value }) => [type, value])));
	},

	getRelativeDateTime(date: DateType) {
		const lang = getCachedSetting("general.language");
		const rtf = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });

		const dateObj = !(date instanceof Date) ? new Date(date) : date;
		if (dateObj.toString() === "Invalid Date") return "Invalid Date";

		const today = new Date();
		const diffMs = dateObj.getTime() - today.getTime();

		const diffSeconds = Math.round(diffMs / 1000);
		if (Math.abs(diffSeconds) < 60) {
			return rtf.format(diffSeconds, "second");
		}

		const diffMinutes = Math.round(diffMs / (1000 * 60));
		if (Math.abs(diffMinutes) < 60) {
			return rtf.format(diffMinutes, "minute");
		}

		const diffHours = Math.round(diffMs / (1000 * 60 * 60));
		if (Math.abs(diffHours) < 24) {
			return rtf.format(diffHours, "hour");
		}

		const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
		if (diffDays > -30 && diffDays < 0) {
			return rtf.format(diffDays, "day");
		}

		const diffMonths = Math.round(diffDays / 30);
		if (diffMonths > -12 && diffMonths < 0) {
			return rtf.format(diffMonths, "month");
		}

		const diffYears = Math.round(diffDays / 365);
		if (diffYears < 0) {
			return rtf.format(diffYears, "year");
		}

		return DateUtils.formatDate(dateObj);
	},

	sort(dateA: DateType, dateB: DateType) {
		if (dateA && dateB) {
			return new Date(dateB).getTime() - new Date(dateA).getTime();
		}

		if (!dateA && dateB) return 1;
		if (dateA && !dateB) return -1;

		return 0;
	},
};

export default DateUtils;
