import t from "@ext/localization/locale/translate";
import type { QuizUser } from "@ext/markdown/elements/answer/types";
import { hasOptions } from "@ext/markdown/elements/question/logic/questionTypeTraits";
import { CHART_COLORS } from "@ui-kit/Chart/colors";
import { useCallback, useMemo, useState } from "react";
import { maxOf, minOf } from "../../analytics/extent";
import { defaultLineQuestion, groupedDailySeries, lineGroups } from "../../analytics/lineGroups";
import { type QuestionSummary, summarizeQuestion } from "../../analytics/questionSummaries";
import { cumulative, dailySeries } from "../../analytics/series";
import {
	type ChoiceFilter,
	dashboardQuestions,
	matchesFilter,
	parseRangeToken,
	valuesOf,
} from "../../analytics/surveyFilters";
import { surveyKpis } from "../../analytics/surveyKpis";
import type { FormAnswer, FormData } from "../../analytics/types";
import { versionMarkers } from "../../analytics/versionMarkers";
import type { QuizStoredQuestion } from "../../types/QuizComponentTypes";
import type { ChartSeries } from "../chart/useTimelinePlot";
import { formatDayRange } from "../format";
import type { AnswersRange } from "../useFormAnswers";
import { groupColor, groupTitle } from "./lineGroupView";
import { type ConditionPart, questionCondition } from "./questionCondition";

export type QuestionCardModel = {
	question: QuizStoredQuestion;
	number: number;
	summary: QuestionSummary;
	baseline: QuestionSummary | null;
	selected: ReadonlySet<string>;
	condition: ConditionPart[];
};

export type ActiveFilter = { questionId: string; answerId: string; questionTitle: string; answerTitle: string };

interface UseSurveyDashboardArgs {
	data: FormData;
	version: string | null;
	range: AnswersRange;
}

const NO_SELECTION: ReadonlySet<string> = new Set();

const bounds = (answers: FormAnswer[]) => {
	if (!answers.length) return null;
	const times = answers.map((answer) => answer.createdAt.getTime());
	return { from: new Date(minOf(times)), to: new Date(maxOf(times)) };
};

const ALL_KEY = "all";

const filterLabel = (question: QuizStoredQuestion, token: string, userNames: ReadonlyMap<string, string>): string => {
	const range = parseRangeToken(token);
	if (!range) {
		return question.answers.find((answer) => answer.id === token)?.title ?? userNames.get(token) ?? token;
	}
	const isDate = /^\d{4}-\d{2}-\d{2}$/.test(range.from);
	return isDate
		? formatDayRange(range.from, range.to)
		: range.from === range.to
			? range.from
			: `${range.from}–${range.to}`;
};

const withToggled = (filter: ChoiceFilter, questionId: string, answerId: string): ChoiceFilter => {
	const next = new Map(filter);
	const chosen = new Set(filter.get(questionId));
	if (!chosen.delete(answerId)) chosen.add(answerId);
	if (chosen.size) next.set(questionId, chosen);
	else next.delete(questionId);
	return next;
};

export const useSurveyDashboard = ({ data, version, range }: UseSurveyDashboardArgs) => {
	const [filter, setFilter] = useState<ChoiceFilter>(() => new Map());

	const scoped = useMemo(
		() =>
			version ? data.answers.filter((answer) => data.versions[answer.version].hash === version) : data.answers,
		[data, version],
	);
	const filtered = useMemo(() => scoped.filter((answer) => matchesFilter(answer, filter)), [scoped, filter]);

	const questions = useMemo(() => dashboardQuestions(data), [data]);
	const cards = useMemo<QuestionCardModel[]>(
		() =>
			questions.map((question, index) => {
				const summary = summarizeQuestion(
					data,
					question.id,
					scoped.filter((answer) => matchesFilter(answer, filter, question.id)),
				);
				const narrowedByOthers = [...filter].some(([id, chosen]) => id !== question.id && chosen.size > 0);
				return {
					question,
					number: index + 1,
					summary,
					baseline:
						narrowedByOthers && summary.kind === "choice"
							? summarizeQuestion(data, question.id, scoped)
							: null,
					selected: filter.get(question.id) ?? NO_SELECTION,
					condition: questionCondition(question, questions),
				};
			}),
		[data, questions, scoped, filter],
	);

	const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);
	const activeCard = useMemo(
		() => cards.find((card) => card.question.id === activeQuestionId) ?? cards[0] ?? null,
		[cards, activeQuestionId],
	);

	const choiceQuestions = useMemo(() => data.latest.questions.filter((q) => hasOptions(q.type)), [data]);
	const [lineChoice, setLineChoice] = useState<{ id: string | null } | null>(null);
	const [isCumulative, setCumulative] = useState(true);
	const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
	const lineQuestion = useMemo(
		() =>
			lineChoice
				? (choiceQuestions.find((q) => q.id === lineChoice.id) ?? null)
				: defaultLineQuestion(choiceQuestions),
		[lineChoice, choiceQuestions],
	);

	const lineBase = useMemo(
		() => scoped.filter((answer) => matchesFilter(answer, filter, lineQuestion?.id)),
		[scoped, filter, lineQuestion],
	);
	const groups = useMemo(() => (lineQuestion ? lineGroups(lineQuestion, lineBase) : []), [lineQuestion, lineBase]);

	const chart = useMemo(() => {
		const found = bounds(scoped);
		if (!found) return { days: [] as string[], series: [] as ChartSeries[], markers: [] };
		const span = { from: range.from ?? found.from, to: range.to ?? found.to };
		const perGroup = lineQuestion
			? groupedDailySeries(lineBase, span, lineQuestion.id, groups)
			: dailySeries(lineBase, span).map((point) => ({
					day: point.day,
					values: { [ALL_KEY]: point.values.all ?? 0 },
				}));
		const days = perGroup.map((point) => point.day);
		const describe = lineQuestion
			? groups.map((group, index) => ({
					key: group.key,
					name: groupTitle(group),
					color: groupColor(group, index),
				}))
			: [{ key: ALL_KEY, name: t("enterprise.admin.quiz.dashboard.chart.answers"), color: CHART_COLORS.blue }];
		const series = describe.map((item) => {
			const values = perGroup.map((point) => point.values[item.key] ?? 0);
			return { ...item, values: isCumulative ? cumulative(values) : values };
		});
		return { days, series, markers: version ? [] : versionMarkers(data.versions, days) };
	}, [scoped, range, lineQuestion, lineBase, groups, isCumulative, version, data.versions]);

	const kpis = useMemo(() => surveyKpis(data, filtered), [data, filtered]);

	const selectLine = useCallback((id: string | null) => {
		setLineChoice({ id });
		setHidden(new Set());
	}, []);
	const toggleSeries = useCallback(
		(key: string) =>
			setHidden((prev) => {
				const next = new Set(prev);
				if (!next.delete(key)) next.add(key);
				return next;
			}),
		[],
	);

	const userNames = useMemo(() => {
		const map = new Map<string, string>();
		const userQuestions = questions.filter((question) => question.type === "user");
		for (const answer of scoped) {
			for (const question of userQuestions) {
				for (const value of Object.values(valuesOf(answer, question.id))) {
					if (!Array.isArray(value)) continue;
					for (const user of value as QuizUser[]) {
						const name = user.name?.trim() ?? "";
						if (name && name.toLowerCase() !== user.email.trim().toLowerCase() && !map.has(user.email)) {
							map.set(user.email, name);
						}
					}
				}
			}
		}
		return map;
	}, [questions, scoped]);

	const activeFilters = useMemo<ActiveFilter[]>(
		() =>
			[...filter].flatMap(([questionId, answerIds]) => {
				const question = questions.find((item) => item.id === questionId);
				if (!question) return [];
				return [...answerIds].map((answerId) => ({
					questionId,
					answerId,
					questionTitle: question.title,
					answerTitle: filterLabel(question, answerId, userNames),
				}));
			}),
		[filter, questions, userNames],
	);

	const toggle = useCallback(
		(questionId: string, answerId: string) => setFilter((prev) => withToggled(prev, questionId, answerId)),
		[],
	);
	const clear = useCallback(() => setFilter(new Map()), []);

	return {
		cards,
		activeCard,
		selectQuestion: setActiveQuestionId,
		chart,
		kpis,
		choiceQuestions,
		lineQuestion,
		selectLine,
		isCumulative,
		setCumulative,
		hidden,
		toggleSeries,
		groups,
		lineBase,
		filter,
		activeFilters,
		toggle,
		clear,
		answers: filtered,
		total: scoped.length,
		isEmpty: scoped.length === 0,
	};
};

export type SurveyDashboardModel = ReturnType<typeof useSurveyDashboard>;
