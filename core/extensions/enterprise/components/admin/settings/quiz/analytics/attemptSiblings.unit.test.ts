import { getQuizFixture } from "@sb/quizAnalyticsFixtures";
import { attemptSiblings } from "./attemptSiblings";
import { toFormData } from "./formData";

describe("attemptSiblings", () => {
	it("lists the attempts of one person in order with their version", () => {
		const data = toFormData(7, getQuizFixture("ib").dto);
		const siblingsOf = attemptSiblings(data);
		const retaker = data.answers.find((answer) => answer.attemptsOf > 1);
		if (!retaker) throw new Error("fixture has no retaker");
		const list = siblingsOf(retaker.userMail);
		expect(list).toHaveLength(retaker.attemptsOf);
		expect(list.map((item) => item.no)).toEqual(list.map((_, index) => index + 1));
		expect(list.every((item) => item.versionNumber >= 1)).toBe(true);
	});

	it("is empty for an unknown person", () => {
		const data = toFormData(7, getQuizFixture("ib").dto);
		expect(attemptSiblings(data)("nobody@x.y")).toEqual([]);
	});
});

it("retains each sibling's completion metadata", () => {
	const data = toFormData(7, getQuizFixture("ib").dto);
	const answer = { ...data.answers[0], startedAt: new Date("2026-10-01T10:00:00Z"), timedOut: true };
	expect(attemptSiblings({ ...data, answers: [answer] })(answer.userMail)[0]).toMatchObject({
		startedAt: answer.startedAt,
		timedOut: true,
		createdAt: answer.createdAt,
	});
});
