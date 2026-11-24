import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import { FadeReveal } from "./FadeReveal";

describe("FadeReveal", () => {
	it("keeps content in place and only changes its interactive visibility", () => {
		const action = createElement("button", { type: "button" }, "Move property");
		const { container, rerender } = render(createElement(FadeReveal, { isVisible: false }, action));

		const wrapper = container.firstElementChild;
		expect(wrapper?.getAttribute("data-state")).toBe("hidden");
		expect(wrapper?.className).toContain("opacity-0");
		expect(wrapper?.className).toContain("pointer-events-none");
		expect(wrapper?.className).not.toContain("translate");
		expect(wrapper?.className).not.toContain("w-0");
		expect(screen.queryByRole("button", { name: "Move property" })).not.toBeNull();

		rerender(createElement(FadeReveal, { isVisible: true }, action));

		expect(wrapper?.getAttribute("data-state")).toBe("visible");
		expect(wrapper?.className).toContain("opacity-100");
		expect(wrapper?.className).toContain("pointer-events-auto");
	});
});
