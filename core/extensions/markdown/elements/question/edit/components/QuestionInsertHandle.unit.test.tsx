import { render } from "@testing-library/react";
import type { ReactWidgetDecorationProps } from "@tiptap/react";
import { QuestionInsertHandle } from "./QuestionInsertHandle";

const props = { editor: null, getPos: () => 0 } as unknown as ReactWidgetDecorationProps;

describe("QuestionInsertHandle", () => {
	test("the hover strip fills the gap without taking space and the button stays focusable", () => {
		const { container } = render(<QuestionInsertHandle {...props} />);
		const anchor = container.firstElementChild as HTMLElement;
		const gap = anchor.firstElementChild as HTMLElement;
		expect(anchor.className).toContain("h-0");
		expect(gap.className).toContain("group");
		expect(gap.className).toContain("absolute");
		expect(gap.className).toContain("bottom-0");
		expect(gap.className).toContain("h-4");
		expect(gap.querySelector("button[aria-label]")?.className).toContain("size-8");
	});

	test("the line and the button are hidden until the gap is hovered or focused", () => {
		const { container } = render(<QuestionInsertHandle {...props} />);
		const revealed = container.querySelectorAll('[data-state="hidden"]');
		expect(revealed).toHaveLength(2);
		for (const node of revealed) expect(node.className).toContain("group-hover:opacity-100");
	});
});
