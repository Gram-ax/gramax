import type { Article } from "@core/FileStructue/Article/Article";
import type { QuizTestCreate } from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import type GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import type { Question } from "@ext/markdown/elements/question/types";
import type { QuizSettings } from "@ext/quiz/models/types";
import { buildQuizTestSnapshot } from "./buildQuizTestSnapshot";
import { getTestId } from "./getIds";
import { QuizRequestError } from "./QuizRequestError";

export const hasQuizLimits = (settings: QuizSettings | undefined) =>
	settings?.timeLimit !== undefined || settings?.maxAttempts !== undefined;

const canonical = (value: unknown): string => {
	if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
	if (value && typeof value === "object")
		return `{${Object.entries(value)
			.filter(([, v]) => v !== undefined)
			.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
			.map(([key, v]) => `${JSON.stringify(key)}:${canonical(v)}`)
			.join(",")}}`;
	return JSON.stringify(value);
};

export const ensureQuizTestSnapshot = async ({
	article,
	catalogName,
	gvc,
	questions,
	settings,
	supportsAttempts,
	add,
	exists,
}: {
	article: Article;
	catalogName: string;
	gvc: GitVersionControl;
	questions: ReadonlyMap<string, Question>;
	settings: QuizSettings | undefined;
	supportsAttempts: boolean;
	add: (test: QuizTestCreate) => Promise<boolean>;
	exists: (id: number) => Promise<boolean>;
}): Promise<number> => {
	if (!supportsAttempts && hasQuizLimits(settings)) throw new QuizRequestError("unsupported");
	const snapshot = buildQuizTestSnapshot(article, catalogName, questions, settings);
	if (!supportsAttempts) {
		const id = await getTestId(article, catalogName, gvc);
		if (!(await exists(id)) && !(await add({ id, ...snapshot }))) throw new QuizRequestError("unavailable");
		return id;
	}
	// Separate namespace prevents old HEAD-only registrations from pinning incomplete settings.
	const source = canonical(["gramax-quiz-snapshot-v2", (await gvc.getHeadCommit()).toString(), snapshot]);
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source));
	const view = new DataView(digest);
	const id = Number(((BigInt(view.getUint32(0)) << 32n) | BigInt(view.getUint32(4))) >> 11n) || 1;
	if (!(await add({ id, ...snapshot }))) throw new QuizRequestError("unavailable");
	return id;
};
