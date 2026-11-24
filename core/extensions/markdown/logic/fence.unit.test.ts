import { getFence } from "@ext/markdown/logic/fence";

describe("Fence of the minimal length that still holds the content", () => {
	test("three backticks by default", () => {
		expect(getFence("graph TD;\n  A-->B;")).toBe("```");
	});

	test("empty content", () => {
		expect(getFence("")).toBe("```");
	});

	test("content is undefined", () => {
		expect(getFence(undefined)).toBe("```");
	});

	test("one or two backticks inside do not lengthen it", () => {
		expect(getFence("inline `code` and ``double``")).toBe("```");
	});

	test("three backticks inside make it four", () => {
		expect(getFence('graph TD;\n  A["a ``` b"]-->B;')).toBe("````");
	});

	test("the longest run wins, not the first", () => {
		expect(getFence("``` and then `````")).toBe("``````");
	});

	test("a run at the start of a line counts too", () => {
		expect(getFence("```js\nconst a = 1;\n```")).toBe("````");
	});
});
