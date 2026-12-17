import type { QuizFormAnswerItem } from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";

export const numberAttempts = (items: Omit<QuizFormAnswerItem, "attemptNo" | "attemptsOf">[]): QuizFormAnswerItem[] => {
	const ordered = [...items].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id);
	const attemptsOf = new Map<string, number>();
	for (const item of ordered) attemptsOf.set(item.userMail, (attemptsOf.get(item.userMail) ?? 0) + 1);
	const seen = new Map<string, number>();
	const numbered = new Map(
		ordered.map((item) => {
			const attemptNo = (seen.get(item.userMail) ?? 0) + 1;
			seen.set(item.userMail, attemptNo);
			return [item.id, { ...item, attemptNo, attemptsOf: attemptsOf.get(item.userMail) ?? attemptNo }] as const;
		}),
	);
	return items.map((item) => numbered.get(item.id) as QuizFormAnswerItem);
};
