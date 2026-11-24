import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import { VIEWPORT_PADDING } from "../../../../ui-kit/lib/floating";
import { RIGHT_NAVIGATION_WIDTH } from "./constants";
import RightNavigationLayout from "./RightNavigationLayout";

describe("RightNavigationLayout", () => {
	it("contains the fixed navigation width and its viewport padding", () => {
		render(createElement(RightNavigationLayout, null, createElement("div", null, "navigation")));

		expect(screen.getByText("navigation").parentElement?.style.width).toBe(
			`${RIGHT_NAVIGATION_WIDTH + VIEWPORT_PADDING * 2}px`,
		);
	});
});
