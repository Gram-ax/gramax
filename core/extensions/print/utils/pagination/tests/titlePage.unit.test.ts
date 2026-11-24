import { getTitlePageContent } from "../titlePage";

describe("titlePage helpers", () => {
	it("puts the title into the heading and gives the top and bottom bands left and right slots", () => {
		const { titleElement, topElement, bottomElement } = getTitlePageContent("Sample Title");

		expect(titleElement.tagName).toBe("H1");
		expect(titleElement.textContent).toBe("Sample Title");
		expect(topElement.children).toHaveLength(2);
		expect(bottomElement.children).toHaveLength(2);
	});
});
