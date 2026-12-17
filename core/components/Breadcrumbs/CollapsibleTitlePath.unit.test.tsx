import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import CollapsibleTitlePath from "./CollapsibleTitlePath";

const TITLES = ["Gramax Board", "PRD", "Cloud", "Plans"];

// jsdom lays nothing out: the path overflows when its content is wider than the list.
const layOut = (contentWidth: number) => {
	jest.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(contentWidth);
	jest.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(100);
};

const renderPath = () =>
	render(
		<TooltipProvider>
			<CollapsibleTitlePath titles={TITLES} />
		</TooltipProvider>,
	);

describe("CollapsibleTitlePath", () => {
	afterEach(() => jest.restoreAllMocks());

	it("shows the whole path when it fits", () => {
		layOut(100);
		renderPath();

		expect(screen.getByRole("list").textContent).toBe("Gramax Board / PRD / Cloud / Plans");
	});

	it("folds the middle titles and keeps the first and the last ones", () => {
		layOut(200);
		renderPath();

		const [first, folded, last] = screen.getAllByRole("listitem");
		expect([first.textContent, folded.textContent, last.textContent]).toEqual([
			"Gramax Board",
			"…PRD / Cloud",
			"Plans",
		]);
		expect(screen.getByText("PRD / Cloud").className).toBe("sr-only");
	});
});
