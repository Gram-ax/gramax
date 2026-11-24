import type { ArticleProblem } from "@ext/git/core/GitPublish/articleCheck/articleCheck";
import { fireEvent, render, screen } from "@testing-library/react";
import { PublishCheckBadge } from "./PublishCheckBadge";

const problem = (level: ArticleProblem["level"]): ArticleProblem => ({ group: "title", level, value: "v" });
const brokenLink = (value: string): ArticleProblem => ({ group: "links", level: "warning", value });

const openPopover = (problems: ArticleProblem[]) => {
	render(<PublishCheckBadge problems={problems} />);
	fireEvent.click(screen.getByTestId("publish-check-badge"));
	return screen.getByTestId("publish-check-popover");
};

describe("PublishCheckBadge", () => {
	test("an article with errors and warnings shows both marks, each with its own count", () => {
		const { getByTestId } = render(
			<PublishCheckBadge problems={[problem("error"), brokenLink("./a.md"), brokenLink("./b.md")]} />,
		);
		const marks = [...getByTestId("publish-check-badge").querySelectorAll(":scope > span")];
		expect(marks.map((mark) => mark.textContent)).toEqual(["1", "2"]);
		expect(marks[0].querySelector(".text-status-error-fg")).not.toBeNull();
		expect(marks[1].querySelector(".text-status-warning-fg")).not.toBeNull();
	});

	test("an article with warnings only shows a yellow mark", () => {
		const { container } = render(<PublishCheckBadge problems={[problem("warning")]} />);
		expect(container.querySelector(".text-status-warning-fg")).not.toBeNull();
		expect(container.querySelector(".text-status-error-fg")).toBeNull();
	});

	test("an article without problems shows nothing", () => {
		const { container } = render(<PublishCheckBadge problems={[]} />);
		expect(container.innerHTML).toBe("");
	});

	test("the mark carries the error check's heart before the level marks", () => {
		const { getByTestId } = render(<PublishCheckBadge problems={[problem("error")]} />);
		expect(getByTestId("publish-check-badge").firstElementChild?.innerHTML).toContain("heart-pulse");
	});

	test("the popover is the article's error check: its errors before its warnings", () => {
		const popover = openPopover([brokenLink("./a.md"), problem("error")]);
		expect(popover.querySelector("h4")?.textContent).toBe("Error check");
		const items = [...popover.querySelectorAll(":scope > ul > li")];
		expect(items.map((item) => item.querySelector(".font-medium")?.textContent)).toEqual(["Title.", "Links."]);
		expect(items[0].querySelector(".font-medium")?.className).toContain("text-status-error-fg");
		expect(items[1].querySelector(".font-medium")?.className).toContain("text-status-warning-fg");
	});

	test("a rule reads as its name and what must hold in one line, the title rule without a detail", () => {
		const popover = openPopover([problem("error")]);
		expect(popover.querySelector("li")?.textContent).toBe("Title. An article must have a title");
	});

	test("one broken link stands under its rule as a line", () => {
		const popover = openPopover([brokenLink("./a.md")]);
		expect(popover.querySelector("li ul")).toBeNull();
		expect(popover.textContent).toContain("./a.md");
	});

	test("several broken links make a list under one rule", () => {
		const popover = openPopover([brokenLink("./a.md"), brokenLink("./b.md")]);
		expect(popover.querySelectorAll(":scope > ul > li")).toHaveLength(1);
		expect([...popover.querySelectorAll("li ul li")].map((item) => item.textContent)).toEqual(["./a.md", "./b.md"]);
	});
});
