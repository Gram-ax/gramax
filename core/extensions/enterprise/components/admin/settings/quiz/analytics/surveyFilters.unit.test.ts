import { type ChoiceFilter, matchesFilter, parseRangeToken, rangeToken } from "./surveyFilters";
import type { FormAnswer } from "./types";

const answer = (values: Record<string, unknown>): FormAnswer => ({
	id: 1,
	userMail: "a",
	createdAt: new Date(2026, 9, 1),
	startedAt: null,
	timedOut: false,
	version: 0,
	attemptNo: 1,
	attemptsOf: 1,
	score: null,
	successful: null,
	threshold: null,
	answers: [{ questionId: "q", answersIds: values }] as FormAnswer["answers"],
});

const only = (token: string): ChoiceFilter => new Map([["q", new Set([token])]]);

describe("range filters", () => {
	it("round-trips a range token", () => {
		expect(parseRangeToken(rangeToken(2, 3))).toEqual({ from: "2", to: "3" });
		expect(parseRangeToken("a-choice")).toBeNull();
		expect(parseRangeToken(rangeToken(2, 3, true))).toEqual({ from: "2", to: "3", openEnd: true });
	});

	it("keeps numeric answers inside an inclusive range", () => {
		const filter = only(rangeToken(2, 3));
		expect(matchesFilter(answer({ v: 2 }), filter)).toBe(true);
		expect(matchesFilter(answer({ v: 3 }), filter)).toBe(true);
		expect(matchesFilter(answer({ v: 4 }), filter)).toBe(false);
	});

	it("leaves the upper edge of an open-ended range to the next one", () => {
		const filter = only(rangeToken(1.5, 2.5, true));
		expect(matchesFilter(answer({ v: 1.5 }), filter)).toBe(true);
		expect(matchesFilter(answer({ v: 2.5 }), filter)).toBe(false);
	});

	it("keeps dates and date periods that overlap the range", () => {
		const filter = only(rangeToken("2026-10-05", "2026-10-11"));
		expect(matchesFilter(answer({ v: "2026-10-07" }), filter)).toBe(true);
		expect(matchesFilter(answer({ v: "2026-10-01/2026-10-05" }), filter)).toBe(true);
		expect(matchesFilter(answer({ v: "2026-10-01/2026-10-04" }), filter)).toBe(false);
		expect(matchesFilter(answer({ v: "2026-10-12" }), filter)).toBe(false);
	});

	it("still matches plain option ids next to ranges", () => {
		const filter: ChoiceFilter = new Map([["q", new Set([rangeToken(0, 1), "opt-a"])]]);
		expect(matchesFilter(answer({ "opt-a": true }), filter)).toBe(true);
		expect(matchesFilter(answer({ "opt-b": true }), filter)).toBe(false);
	});
});
