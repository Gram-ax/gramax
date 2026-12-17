import { useCallback, useMemo, useState } from "react";
import { pickAttempts } from "../../analytics/attempts";
import { maxOf, minOf } from "../../analytics/extent";
import { type ItemStat, itemStats } from "../../analytics/itemStats";
import { cumulativePassSeries, dailyPassSeries } from "../../analytics/passSeries";
import { hasValue } from "../../analytics/questionSummaries";
import { isScored, scoreAnswerAt } from "../../analytics/scoring";
import { scoreHistogram, weeklyTable } from "../../analytics/series";
import { testKpis } from "../../analytics/testKpis";
import type { AttemptMode, FormAnswer, FormData, FormVersion, KeyOverride, ScoredAnswer } from "../../analytics/types";
import { versionMarkers } from "../../analytics/versionMarkers";
import { appliesTo } from "../../analytics/whatIf";
import type { QuizStoredQuestion } from "../../types/QuizComponentTypes";
import type { AnswersRange } from "../useFormAnswers";
import { dayEnd, dayStart } from "./dayKey";

export type QuestionRow = {
	question: QuizStoredQuestion;
	number: number;
	stat: ItemStat;
	canRecalc: boolean;
	testKey: string[];
};

export type UnscoredRow = { question: QuizStoredQuestion; number: number; answered: number };

type PassPoint = { date: string; passed: number; failed: number };

interface UseTestDashboardArgs {
	data: FormData;
	version: string | null;
	range: AnswersRange;
}

const RECALC_TYPES = new Set<QuizStoredQuestion["type"]>(["one", "many", "select"]);

const bounds = (answers: FormAnswer[]) => {
	const times = answers.map((answer) => answer.createdAt.getTime());
	return { from: new Date(minOf(times)), to: new Date(maxOf(times)) };
};

const withKey = (question: QuizStoredQuestion, override: KeyOverride): QuizStoredQuestion => {
	const chosen = new Set(override.answerIds);
	return { ...question, answers: question.answers.map((answer) => ({ ...answer, correct: chosen.has(answer.id) })) };
};

export type KeyPreview = { passRate: number | null; p: number | null };

export const useTestDashboard = ({ data, version, range }: UseTestDashboardArgs) => {
	const [mode, setMode] = useState<AttemptMode>("last");
	const [thresholdChoice, setThresholdChoice] = useState<{ value: number | null } | null>(null);
	const [histogramBin, setHistogramBin] = useState<number | null>(null);
	const [week, setWeek] = useState<string | null>(null);
	const [sheet, setSheet] = useState<{ questionId: string | null; isOpen: boolean }>({
		questionId: null,
		isOpen: false,
	});

	const viewed: FormVersion = useMemo(
		() => data.versions.find((item) => item.hash === version) ?? data.latest,
		[data, version],
	);
	const maxThreshold = useMemo(() => viewed.questions.filter(isScored).length, [viewed]);
	const defaultThreshold = viewed.settings?.countOfCorrectAnswers || null;
	const explicitThreshold = thresholdChoice
		? thresholdChoice.value === null
			? null
			: Math.min(thresholdChoice.value, maxThreshold)
		: undefined;
	const threshold = explicitThreshold === undefined ? defaultThreshold : explicitThreshold;

	const scoped = useMemo(
		() =>
			data.answers.filter(
				(answer) =>
					(!version || data.versions[answer.version].hash === version) &&
					(!range.from || answer.createdAt >= range.from) &&
					(!range.to ||
						answer.createdAt <=
							new Date(range.to.getFullYear(), range.to.getMonth(), range.to.getDate(), 23, 59, 59, 999)),
			),
		[data, version, range],
	);

	const scoreWith = useCallback(
		(override: KeyOverride | undefined) => {
			const all: ScoredAnswer[] = scoped.map((answer) => ({
				...answer,
				...scoreAnswerAt(
					data.versions[answer.version],
					answer,
					override && appliesTo(data, answer, override) ? override : undefined,
					explicitThreshold,
				),
			}));
			const byId = new Map(all.map((answer) => [answer.id, answer]));
			return { all, units: pickAttempts(all, mode, (answer) => byId.get(answer.id)?.score ?? 0) };
		},
		[data, scoped, explicitThreshold, mode],
	);

	const { all: scoredAll, units } = useMemo(() => scoreWith(undefined), [scoreWith]);

	const span = useMemo(() => {
		if (!scoped.length) return null;
		const found = bounds(scoped);
		return { from: range.from ?? found.from, to: range.to ?? found.to };
	}, [scoped, range]);

	const series = useMemo<PassPoint[]>(() => (span ? dailyPassSeries(units, span) : []), [units, span]);

	const weeks = useMemo(() => (span ? weeklyTable(units, span) : []), [units, span]);

	const histogram = useMemo(
		() => scoreHistogram(units, Math.max(0, maxOf(units.map((answer) => answer.scored)))),
		[units],
	);

	const questions = viewed.questions;
	const rows = useMemo<QuestionRow[]>(() => {
		const stats = new Map(itemStats(units, questions).map((stat) => [stat.questionId, stat]));
		return questions.flatMap((question, index) => {
			const stat = stats.get(question.id);
			if (!stat) return [];
			const testKey = question.answers.filter((answer) => answer.correct === true).map((answer) => answer.id);
			return [{ question, number: index + 1, stat, canRecalc: RECALC_TYPES.has(question.type), testKey }];
		});
	}, [units, questions]);

	const previewKey = useCallback(
		(question: QuizStoredQuestion, override: KeyOverride): KeyPreview => {
			const preview = scoreWith(override).units;
			const withResult = preview.filter((answer) => answer.passed !== null);
			const [stat] = itemStats(preview, [withKey(question, override)]);
			return {
				passRate: withResult.length
					? withResult.filter((answer) => answer.passed).length / withResult.length
					: null,
				p: stat?.n ? stat.p : null,
			};
		},
		[scoreWith],
	);

	const unscored = useMemo<UnscoredRow[]>(
		() =>
			questions.flatMap((question, index) =>
				isScored(question)
					? []
					: [
							{
								question,
								number: index + 1,
								answered: units.filter((answer) => hasValue(answer, question.id)).length,
							},
						],
			),
		[questions, units],
	);

	const kpis = useMemo(
		() =>
			testKpis(
				units,
				scoredAll,
				rows.map((row) => ({ number: row.number, stat: row.stat })),
			),
		[units, scoredAll, rows],
	);

	const chart = useMemo(() => {
		const days = series.map((point) => point.date);
		return {
			days,
			cumulative: cumulativePassSeries(scoredAll, days, mode),
			daily: series,
			markers: version ? [] : versionMarkers(data.versions, days),
		};
	}, [series, scoredAll, mode, version, data.versions]);

	const flaggedQuestionIds = useMemo<ReadonlySet<string>>(
		() => new Set(rows.filter((row) => row.stat.flags.includes("key")).map((row) => row.question.id)),
		[rows],
	);

	const attemptsWeek = useMemo(() => {
		const selected = weeks.find((item) => item.from === week);
		return selected ? { from: dayStart(selected.from), to: dayEnd(selected.to) } : undefined;
	}, [week, weeks]);

	const attemptsRowFilter = useMemo(() => {
		if (histogramBin === null) return undefined;
		const ids = new Set(units.filter((answer) => answer.score === histogramBin).map((answer) => answer.id));
		return (row: { id: number }) => ids.has(row.id);
	}, [histogramBin, units]);

	const toggleBin = useCallback((score: number) => setHistogramBin((prev) => (prev === score ? null : score)), []);
	const toggleWeek = useCallback((from: string) => setWeek((prev) => (prev === from ? null : from)), []);
	const openQuestion = useCallback((questionId: string) => setSheet({ questionId, isOpen: true }), []);
	const closeQuestion = useCallback(() => setSheet((prev) => ({ ...prev, isOpen: false })), []);
	const setThreshold = useCallback((value: number | null) => setThresholdChoice({ value }), []);
	const reset = useCallback(() => setThresholdChoice(null), []);

	return {
		mode,
		setMode,
		threshold,
		setThreshold,
		maxThreshold,
		previewKey,
		reset,
		isRecalculated: thresholdChoice !== null,
		histogramBin,
		toggleBin,
		week,
		toggleWeek,
		attemptsWeek,
		attemptsRowFilter,
		sheetQuestionId: sheet.questionId,
		isSheetOpen: sheet.isOpen,
		openQuestion,
		closeQuestion,
		viewed,
		showDuration:
			(version ? [viewed] : data.versions).some((item) => (item.settings?.timeLimit ?? 0) > 0) ||
			scoped.some((answer) => answer.startedAt !== null),
		kpis,
		chart,
		weeks,
		histogram,
		rows,
		flaggedQuestionIds,
		unscored,
		units,
		isEmpty: scoped.length === 0,
	};
};

export type TestDashboardModel = ReturnType<typeof useTestDashboard>;
