// Days are counted on the local calendar: a day is not 24 hours where clocks change for summer time.

export const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

export const addDays = (date: Date, days: number) =>
	new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

export const daysBetween = (from: Date, to: Date) =>
	Math.round(
		(Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) -
			Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) /
			86_400_000,
	);

// Days since `origin`, with the part of the day already gone as a fraction.
export const dayOffset = (origin: Date, date: Date) => {
	const day = startOfDay(date);
	const length = +addDays(day, 1) - +day;
	return daysBetween(origin, day) + (+date - +day) / length;
};

// The last day a task covers: its end is exclusive.
export const lastDay = (end: Date) => startOfDay(new Date(+end - 1));

export const dayKey = (date: Date) =>
	`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

// Monday of the week the date falls in.
export const startOfWeek = (date: Date) => addDays(date, -((date.getDay() + 6) % 7));

// Mermaid counts a duration from the start day, which it never skips, and skips excluded days after it.
export const countWorkdays = (start: Date, end: Date, skipped: ReadonlySet<string>) => {
	let days = 1;
	for (let day = addDays(startOfDay(start), 1); +day < +end; day = addDays(day, 1))
		if (!skipped.has(dayKey(day))) days++;
	return days;
};

// The day after the last of `days` workdays counted from `start`.
export const addWorkdays = (start: Date, days: number, skipped: ReadonlySet<string>) => {
	let counted = 1;
	let day = addDays(startOfDay(start), 1);
	for (; counted < days; day = addDays(day, 1)) if (!skipped.has(dayKey(day))) counted++;
	return day;
};
