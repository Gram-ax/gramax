import { act, fireEvent, render, screen } from "@testing-library/react";
import AddWidgetMenu from "./AddWidgetMenu";

describe("AddWidgetMenu", () => {
	test("a picked widget leaves the focus off the trigger, whose focusing would stop the scroll to the widget", async () => {
		const onSelect = jest.fn();
		render(
			<AddWidgetMenu onSelect={onSelect}>
				<button type="button">Add</button>
			</AddWidgetMenu>,
		);
		const trigger = screen.getByRole("button", { name: "Add" });
		trigger.focus();

		fireEvent.keyDown(trigger, { key: "Enter" });
		fireEvent.click((await screen.findAllByRole("menuitem"))[1]);

		expect(onSelect).toHaveBeenCalledWith("content");
		expect(screen.queryByRole("menu")).toBeNull();
		// the menu hands the focus back from a timer
		await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
		expect(document.activeElement).not.toBe(trigger);
	});
});
