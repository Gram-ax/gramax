import type { FormAnswer, FormData } from "./types";

export type AttemptSibling = {
	id: number;
	no: number;
	of: number;
	createdAt: Date;
	startedAt: Date | null;
	timedOut: boolean;
	versionNumber: number;
};

export type SiblingsOf = (userMail: string) => AttemptSibling[];

export const attemptSiblings = (data: FormData): SiblingsOf => {
	const byUser = new Map<string, FormAnswer[]>();
	for (const answer of data.answers) byUser.set(answer.userMail, [...(byUser.get(answer.userMail) ?? []), answer]);
	return (userMail) =>
		(byUser.get(userMail) ?? [])
			.sort((a, b) => a.attemptNo - b.attemptNo)
			.map((answer) => ({
				id: answer.id,
				no: answer.attemptNo,
				of: answer.attemptsOf,
				createdAt: answer.createdAt,
				startedAt: answer.startedAt,
				timedOut: answer.timedOut,
				versionNumber: answer.version + 1,
			}));
};
