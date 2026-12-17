import { reportParams } from "./reportParams";

describe("query of a feedback report", () => {
	test("repeats each picked value of a list and leaves the empty filters out", () => {
		const params = reportParams({
			catalog: ["docs", "cards"],
			author: [],
			search: "",
			cursor: 25,
			from: "2026-10-01",
		});

		expect(params.toString()).toBe("catalog=docs&catalog=cards&cursor=25&from=2026-10-01");
	});
});
