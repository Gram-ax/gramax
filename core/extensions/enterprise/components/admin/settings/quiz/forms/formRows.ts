import type { QuizMode } from "@ext/quiz/models/types";
import { orderVersions } from "../analytics/versionOrder";
import type { QuizFormSummary, QuizFormVersionSummary } from "../types/QuizComponentTypes";

type FormsFilter = { search: string; types: QuizMode[] };

export type QuizFormRowItem =
	| { kind: "form"; key: string; form: QuizFormSummary; expanded: boolean }
	| {
			kind: "version";
			key: string;
			form: QuizFormSummary;
			version: QuizFormVersionSummary;
			number: number;
			current: boolean;
			periodEnd: string | null;
	  };

export const filterForms = (forms: QuizFormSummary[], { search, types }: FormsFilter): QuizFormSummary[] => {
	const query = search.trim().toLowerCase();
	return forms.filter(
		(form) => (!query || form.title.toLowerCase().includes(query)) && (!types.length || types.includes(form.mode)),
	);
};

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

const periodEndBefore = (nextStart: string, ownStart: string): string => {
	const next = new Date(nextStart);
	const dayBefore = new Date(next.getFullYear(), next.getMonth(), next.getDate() - 1);
	return dayBefore < startOfDay(new Date(ownStart)) ? ownStart : dayBefore.toISOString();
};

export const flattenForms = (forms: QuizFormSummary[], expandedIds: ReadonlySet<number>): QuizFormRowItem[] =>
	forms.flatMap((form) => {
		const expanded = expandedIds.has(form.articleId);
		const formRow: QuizFormRowItem = { kind: "form", key: `form-${form.articleId}`, form, expanded };
		if (!expanded) return [formRow];
		const sorted = orderVersions(form.versions).reverse();
		const versionRows = sorted.map(
			(version, index): QuizFormRowItem => ({
				kind: "version",
				key: `version-${form.articleId}-${version.hash}`,
				form,
				version,
				number: sorted.length - index,
				current: index === 0,
				periodEnd: index === 0 ? null : periodEndBefore(sorted[index - 1].firstAnswerAt, version.firstAnswerAt),
			}),
		);
		return [formRow, ...versionRows];
	});
