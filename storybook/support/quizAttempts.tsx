import { AdminNavigationProvider } from "@ext/enterprise/components/admin/contexts/AdminNavigationContext";
import { SettingsContext, type SettingsContextType } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { normalizeQuizAttemptData } from "@ext/enterprise/components/admin/settings/quiz/logic/normalizeQuizTestData";
import type { QuizTest } from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import type { ReactNode } from "react";
import { getQuizFixture, type QuizFixtureId } from "./quizAnalyticsFixtures";

const PAGE_LIMIT = 200;

const attemptRows = (id: QuizFixtureId): QuizTest[] => {
	const fixture = getQuizFixture(id);
	const versions = new Map(fixture.dto.versions.map((version, index) => [version.hash, { version, index }]));
	return [...fixture.dto.answers]
		.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
		.map((answer) => {
			const { version, index } = versions.get(answer.hash);
			return {
				id: answer.id,
				test_id: fixture.articleId,
				test_title: fixture.title,
				score: answer.score ?? 0,
				successful: answer.successful,
				questions_count: version.questions.length,
				scored_count: version.questions.length,
				questions_hash: answer.hash,
				article_id: fixture.articleId,
				test_mode: fixture.mode,
				user_mail: answer.userMail,
				test_version: String(index + 1),
				test_version_date: version.firstAnswerAt,
				created_at: new Date(answer.createdAt),
				started_at: answer.startedAt ? new Date(answer.startedAt) : null,
				timed_out: answer.timedOut ?? false,
			};
		});
};

export const quizAttemptsSettings = (id: QuizFixtureId): Partial<SettingsContextType> => {
	const fixture = getQuizFixture(id);
	const rows = attemptRows(id);
	return {
		getQuizUsersAnswers: async (_cursor, limit, filters) => {
			const matching = rows.filter(
				(row) =>
					(filters?.articleId === undefined || row.article_id === filters.articleId) &&
					(!filters?.hash || row.questions_hash === filters.hash) &&
					(!filters?.from || row.created_at >= filters.from) &&
					(!filters?.to || row.created_at <= filters.to),
			);
			return { data: matching.slice(0, Math.min(limit, PAGE_LIMIT)), has_more: false, next_cursor: null };
		},
		getQuizDetailedUserAnswers: async (testId) => {
			const answer = fixture.dto.answers.find((item) => item.id === testId);
			const version = fixture.dto.versions.find((item) => item.hash === answer.hash);
			return normalizeQuizAttemptData({
				questions: version.questions,
				answers: answer.answers,
				created_at: answer.createdAt,
				started_at: answer.startedAt,
				timed_out: answer.timedOut,
				successful: answer.successful,
				score: answer.score,
			});
		},
		getQuizForms: async () => [],
		searchAnsweredUsers: async () => [],
		searchUsersByEmails: async () => [],
		exportQuizResults: async () => new Blob(),
	};
};

export const WithQuizAttempts = ({ fixture, children }: { fixture: QuizFixtureId; children: ReactNode }) => (
	<AdminNavigationProvider>
		<SettingsContext.Provider value={quizAttemptsSettings(fixture) as SettingsContextType}>
			{children}
		</SettingsContext.Provider>
	</AdminNavigationProvider>
);
