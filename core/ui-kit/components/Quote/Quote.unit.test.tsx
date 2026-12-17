import { render } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { Quote } from "./Quote";

// jsdom lays nothing out, so the gap is pinned by the classes that make it: the bar and the text sit in one
// row of their own with the kit's gap-1.5, the text adds no inset of its own, and a caller's class stays outside.
const lineOf = (container: HTMLElement) => {
	const bar = container.querySelector("[aria-hidden]");
	const line = bar?.parentElement;
	return { bar, line, text: bar?.nextElementSibling };
};

describe("Quote", () => {
	test.each([
		["a plain quote", {}],
		["a quote that opens its source", { onOpen: () => {} }],
		["a quote that can be removed", { onRemove: () => {}, removeLabel: "remove" }],
	])("keeps one gap between the bar and the text in %s", (_, props) => {
		const { container } = render(
			<TooltipProvider>
				<Quote className="gap-8 pl-4" data-testid="quote" {...props}>
					Quoted text
				</Quote>
			</TooltipProvider>,
		);
		const { line, text } = lineOf(container);

		expect(line?.className.split(" ")).toEqual(expect.arrayContaining(["flex", "gap-1.5"]));
		expect(line?.className).not.toMatch(/gap-8|pl-4/);
		expect(line?.children).toHaveLength(2);
		expect(text?.getAttribute("data-testid")).toBe("quote");
		expect(text?.className).not.toMatch(/\b(p|pl|px)-(?!0\b)/);
	});
});
