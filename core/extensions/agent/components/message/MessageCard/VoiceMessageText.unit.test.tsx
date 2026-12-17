import { fireEvent, render, screen } from "@testing-library/react";
import { VoiceMessageText } from "./VoiceMessageText";

const mockTextHeight = (scrollHeight: number) => {
	jest.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(scrollHeight);
	jest.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(60);
};

describe("VoiceMessageText", () => {
	afterEach(() => jest.restoreAllMocks());

	it("shows a short transcript without the toggle", () => {
		mockTextHeight(60);
		render(<VoiceMessageText text="Короткий текст" />);
		expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
	});

	it("expands and collapses a long transcript", () => {
		mockTextHeight(200);
		render(<VoiceMessageText text="Длинный текст" />);

		fireEvent.click(screen.getByRole("button", { name: "Show more" }));
		const collapse = screen.getByRole("button", { name: "Show less" });
		expect(collapse.getAttribute("aria-expanded")).toBe("true");

		fireEvent.click(collapse);
		expect(screen.getByRole("button", { name: "Show more" })).not.toBeNull();
	});
});
