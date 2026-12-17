import { normalizeQuestion, toStoredAnswer } from "../logic/normalizeQuizTestData";
import type { QuizFormAnswers } from "../types/QuizComponentTypes";
import type { FormAnswer, FormData, FormVersion } from "./types";
import { orderVersions } from "./versionOrder";

const byDate = (a: { createdAt: Date; id: number }, b: { createdAt: Date; id: number }) =>
	a.createdAt.getTime() - b.createdAt.getTime() || a.id - b.id;

const toVersions = (dto: QuizFormAnswers): FormVersion[] =>
	orderVersions(
		dto.versions.map((version) => ({
			...version,
			questions: version.questions.map(normalizeQuestion),
			firstAnswerAt: new Date(version.firstAnswerAt),
			latestAt: new Date(version.latestAt),
		})),
	).map((version, index) => ({ ...version, index }));

const toAnswers = (dto: QuizFormAnswers, versions: FormVersion[]): FormAnswer[] => {
	const versionByHash = new Map(versions.map((version) => [version.hash, version.index]));
	return dto.answers
		.map((item) => {
			const version = versionByHash.get(item.hash);
			if (version === undefined) throw new Error(`Answer ${item.id} refers to unknown version ${item.hash}`);
			return {
				id: item.id,
				userMail: item.userMail,
				createdAt: new Date(item.createdAt),
				startedAt: item.startedAt ? new Date(item.startedAt) : null,
				timedOut: item.timedOut ?? false,
				version,
				attemptNo: item.attemptNo,
				attemptsOf: item.attemptsOf,
				score: item.score,
				successful: item.successful,
				threshold: item.threshold || null,
				answers: item.answers.map(({ questionId, answersIds }) => ({
					questionId,
					answersIds: toStoredAnswer(answersIds),
				})),
			};
		})
		.sort(byDate);
};

export const toFormData = (articleId: number, dto: QuizFormAnswers): FormData => {
	const versions = toVersions(dto);
	if (!versions.length) throw new Error(`Form ${articleId} has no versions`);
	const latest = versions[versions.length - 1];
	return {
		articleId,
		mode: latest.settings?.mode ?? "test",
		versions,
		latest,
		answers: toAnswers(dto, versions),
	};
};
