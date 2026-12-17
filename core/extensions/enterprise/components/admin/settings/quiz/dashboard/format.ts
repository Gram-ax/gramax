import DateUtils from "@core-ui/utils/dateUtils";
import { getCachedSetting } from "@ext/settings/logic/cachedSettingsStore";
import { dayStart } from "./test/dayKey";

const numbers = (maximumFractionDigits: number) =>
	new Intl.NumberFormat(getCachedSetting("general.language"), { maximumFractionDigits });

export const formatInt = (value: number): string => numbers(0).format(value);

export const formatDecimal = (value: number, digits = 1): string => numbers(digits).format(value);

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

const toDate = (date: Date | string): Date =>
	typeof date !== "string" ? date : DAY_KEY.test(date) ? dayStart(date) : new Date(date);

const formatInAppLanguage = (date: Date, options: Intl.DateTimeFormatOptions): string =>
	DateUtils.getDateFormatter(options, getCachedSetting("general.language")).format(date);

export const formatShortDay = (date: Date | string): string =>
	formatInAppLanguage(toDate(date), { day: "numeric", month: "short" });

export const formatDayRange = (from: Date | string, to: Date | string): string =>
	`${formatShortDay(from)} — ${formatShortDay(to)}`;

export const formatLongDay = (key: string): string =>
	formatInAppLanguage(dayStart(key), { day: "numeric", month: "long", year: "numeric" });

export const formatNumber = (value: number | null): string => (value === null ? "—" : formatDecimal(value, 1));

export const formatShare = (count: number, total: number): string =>
	total ? `${Math.round((count / total) * 100)}%` : "0%";

export const formatPercent = (ratio: number | null): string => (ratio === null ? "—" : `${Math.round(ratio * 100)}%`);
