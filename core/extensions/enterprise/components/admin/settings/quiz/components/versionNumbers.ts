import { orderVersions } from "../analytics/versionOrder";
import type { QuizFormSummary } from "../types/QuizComponentTypes";

const keyOf = (articleId: number, hash: string) => `${articleId}:${hash}`;

export type VersionNumbers = ReadonlyMap<string, number>;

export const versionNumbers = (forms: QuizFormSummary[]): VersionNumbers =>
	new Map(
		forms.flatMap((form) =>
			orderVersions(form.versions).map(
				(version, index) => [keyOf(form.articleId, version.hash), index + 1] as const,
			),
		),
	);

export const versionNumberOf = (numbers: VersionNumbers, articleId: number, hash: string): number | null =>
	numbers.get(keyOf(articleId, hash)) ?? null;
