import { maxOf, minOf } from "./extent";
import { hasValue } from "./questionSummaries";
import { addDays, dayKey, startOfDay } from "./series";
import { seenBy } from "./surveyFilters";
import type { FormAnswer, FormData } from "./types";

const WEEK_DAYS = 7;

export type SurveyKpis = {
	total: number;
	uniqueMails: number;
	last7: { count: number; previous: number; from: Date; to: Date; hasPreviousWeek: boolean } | null;
	perActiveDay: number | null;
	peak: { count: number; day: Date } | null;
	optional: { count: number; share: number | null; lowest: { number: number; share: number } | null } | null;
};

const daysBetween = (from: Date, to: Date) =>
	Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / 86_400_000);

const weekStats = (answers: FormAnswer[]): SurveyKpis["last7"] => {
	if (!answers.length) return null;
	const times = answers.map((answer) => answer.createdAt.getTime());
	const last = startOfDay(new Date(maxOf(times)));
	const first = startOfDay(new Date(minOf(times)));
	let count = 0;
	let previous = 0;
	for (const answer of answers) {
		const age = daysBetween(answer.createdAt, last);
		if (age < WEEK_DAYS) count++;
		else if (age < WEEK_DAYS * 2) previous++;
	}
	return {
		count,
		previous,
		from: addDays(last, -(WEEK_DAYS - 1)),
		to: last,
		hasPreviousWeek: daysBetween(first, last) >= WEEK_DAYS,
	};
};

const peakDay = (answers: FormAnswer[]) => {
	const perDay = new Map<string, { count: number; day: Date }>();
	for (const answer of answers) {
		const key = dayKey(answer.createdAt);
		const entry = perDay.get(key) ?? { count: 0, day: startOfDay(answer.createdAt) };
		entry.count++;
		perDay.set(key, entry);
	}
	const days = [...perDay.values()];
	const peak = days.reduce<{ count: number; day: Date } | null>(
		(best, day) => (!best || day.count > best.count ? day : best),
		null,
	);
	return { peak, activeDays: days.length };
};

const optionalStats = (data: FormData, answers: FormAnswer[]): SurveyKpis["optional"] => {
	const optional = data.latest.questions
		.map((question, index) => ({ question, number: index + 1 }))
		.filter(({ question }) => !question.required);
	if (!optional.length) return null;
	let seenTotal = 0;
	let gotTotal = 0;
	const shares: { number: number; share: number }[] = [];
	for (const { question, number } of optional) {
		const seen = seenBy(data, question.id, answers);
		const got = seen.filter((answer) => hasValue(answer, question.id)).length;
		seenTotal += seen.length;
		gotTotal += got;
		if (seen.length) shares.push({ number, share: got / seen.length });
	}
	const lowest = shares.reduce<{ number: number; share: number } | null>(
		(best, item) => (!best || item.share < best.share ? item : best),
		null,
	);
	return { count: optional.length, share: seenTotal ? gotTotal / seenTotal : null, lowest };
};

export const surveyKpis = (data: FormData, answers: FormAnswer[]): SurveyKpis => {
	const { peak, activeDays } = peakDay(answers);
	return {
		total: answers.length,
		uniqueMails: new Set(answers.map((answer) => answer.userMail)).size,
		last7: weekStats(answers),
		perActiveDay: activeDays ? answers.length / activeDays : null,
		peak,
		optional: optionalStats(data, answers),
	};
};
