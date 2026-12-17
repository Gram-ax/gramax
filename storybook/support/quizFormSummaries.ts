import { pickAttempts } from "@ext/enterprise/components/admin/settings/quiz/analytics/attempts";
import { toFormData } from "@ext/enterprise/components/admin/settings/quiz/analytics/formData";
import { isScored } from "@ext/enterprise/components/admin/settings/quiz/analytics/scoring";
import type { FormAnswer, FormData } from "@ext/enterprise/components/admin/settings/quiz/analytics/types";
import type {
	QuizFormSummary,
	QuizFormVersionSummary,
} from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import { getQuizFixture, QUIZ_FIXTURE_IDS, type QuizFixture } from "./quizAnalyticsFixtures";

const average = (values: number[]): number | undefined =>
	values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : undefined;

const scoredCounts = (data: FormData) =>
	new Map(data.versions.map((version) => [version.index, version.questions.filter(isScored).length]));

const summarize = (answers: FormAnswer[], scoredCountOf: Map<number, number>) => {
	const lastAttempts = pickAttempts(answers, "last", (answer) => answer.score ?? 0);
	const scores = lastAttempts.flatMap((answer) => {
		const scored = scoredCountOf.get(answer.version);
		return answer.score !== null && scored ? [answer.score / scored] : [];
	});
	const passRate = average(
		lastAttempts.filter((answer) => answer.successful !== null).map((answer) => Number(answer.successful)),
	);
	const avgScore = average(scores);
	const lastAnswer = answers.reduce<Date | null>((max, a) => (!max || a.createdAt > max ? a.createdAt : max), null);
	return {
		answers: answers.length,
		participants: new Set(answers.map((answer) => answer.userMail)).size,
		lastAnswerAt: lastAnswer ? lastAnswer.toISOString() : null,
		...(passRate !== undefined && { passRate }),
		...(avgScore !== undefined && { avgScore }),
	};
};

const toSummary = (fixture: QuizFixture): QuizFormSummary => {
	const data = toFormData(fixture.articleId, fixture.dto);
	const scoredCountOf = scoredCounts(data);
	const versions: QuizFormVersionSummary[] = data.versions.map((version) => ({
		hash: version.hash,
		firstAnswerAt: version.firstAnswerAt.toISOString(),
		latestAt: version.latestAt.toISOString(),
		technicalVersions: 1,
		questionsCount: version.questions.length,
		...summarize(
			data.answers.filter((answer) => answer.version === version.index),
			scoredCountOf,
		),
	}));
	return {
		articleId: fixture.articleId,
		title: fixture.title,
		catalogName: "docs",
		articlePath: fixture.path,
		mode: data.mode,
		questionsCount: data.latest.questions.length,
		...summarize(data.answers, scoredCountOf),
		versions,
	};
};

export const quizFormSummariesFixture = (): QuizFormSummary[] =>
	QUIZ_FIXTURE_IDS.map((id) => toSummary(getQuizFixture(id)));
