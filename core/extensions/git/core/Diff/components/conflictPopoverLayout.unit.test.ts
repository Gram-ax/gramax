import { getConflictPopoverLayout } from "./conflictPopoverLayout";

describe("getConflictPopoverLayout", () => {
	test("aligns the popover with the article and gives it the article width", () => {
		const article = { getBoundingClientRect: () => ({ left: 420, width: 780 }) } as HTMLElement;
		const trigger = { getBoundingClientRect: () => ({ left: 390 }) } as HTMLElement;

		expect(getConflictPopoverLayout(article, trigger)).toEqual({ alignOffset: 30, width: 780 });
	});
});
