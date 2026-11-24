import DateUtils from "@core-ui/utils/dateUtils";

const pad = (n: number) => String(n).padStart(2, "0");

export const toIsoDate = (date: Date): string =>
	`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const fromIsoDate = (value: string): Date => {
	const [year, month, day] = value.split("-").map(Number);
	return new Date(year, month - 1, day);
};

export const isIsoDate = (value: unknown): value is string =>
	typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && toIsoDate(fromIsoDate(value)) === value;

export const toIsoDateRange = (from: Date, to: Date): string => `${toIsoDate(from)}/${toIsoDate(to)}`;

export const parseIsoDateRange = (value: unknown): { from: Date; to: Date } | undefined => {
	if (typeof value !== "string") return undefined;
	const [from, to, ...rest] = value.split("/");
	if (rest.length || !isIsoDate(from) || !isIsoDate(to) || from > to) return undefined;
	return { from: fromIsoDate(from), to: fromIsoDate(to) };
};

export const isIsoDateRange = (value: unknown): value is string => parseIsoDateRange(value) !== undefined;

export const formatIsoDate = (value: string): string =>
	DateUtils.formatDate(fromIsoDate(value), { day: "2-digit", month: "2-digit", year: "numeric" });
