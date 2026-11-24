import getHorizontalScrollMask from "@ui-kit/ScrollShadowContainer/getHorizontalScrollMask";

const box = (scrollLeft: number) => ({ scrollLeft, scrollWidth: 1000, clientWidth: 400 });

describe("getHorizontalScrollMask", () => {
	test("fades only the right edge at the start", () => {
		expect(getHorizontalScrollMask(box(0), 28)).toBe(
			"linear-gradient(to right, black, black calc(100% - 28px), transparent)",
		);
	});

	test("fades both edges in the middle", () => {
		expect(getHorizontalScrollMask(box(300), 28)).toBe(
			"linear-gradient(to right, transparent, black 28px, black calc(100% - 28px), transparent)",
		);
	});

	test("fades only the left edge at the end", () => {
		expect(getHorizontalScrollMask(box(600), 28)).toBe("linear-gradient(to right, transparent, black 28px, black)");
	});

	test("does not mask content that fits", () => {
		expect(getHorizontalScrollMask({ scrollLeft: 0, scrollWidth: 400, clientWidth: 400 }, 28)).toBe("");
	});
});
