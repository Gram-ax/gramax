import { getAvailableChildrens } from "@ext/markdown/elements/answer/edit/logic/getAvailableChildrens";

describe("getAvailableChildrens", () => {
	test.each(["radio", "checkbox"] as const)("shows controls for %s", (type) => {
		expect(getAvailableChildrens(type)).toEqual({ right: true, left: true, content: true });
	});

	test.each(["date", "user", "number", "slider", "scale", "rating"] as const)(
		"shows only placeholder content for %s",
		(type) => {
			expect(getAvailableChildrens(type)).toEqual({ right: false, left: false, content: true });
		},
	);

	test("hides controls when readonly", () => {
		expect(getAvailableChildrens("radio", true)).toEqual({ right: false, left: false, content: true });
	});
});
