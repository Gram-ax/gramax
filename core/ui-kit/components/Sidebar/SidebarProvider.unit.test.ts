import { render } from "@testing-library/react";
import { createElement } from "react";
import { SidebarProvider } from "./index";

const pressModB = (handled: boolean) => {
	const event = new KeyboardEvent("keydown", { key: "b", ctrlKey: true, bubbles: true, cancelable: true });
	if (handled) event.preventDefault();
	document.body.dispatchEvent(event);
};

describe("SidebarProvider", () => {
	let onOpenChange: jest.Mock;

	beforeEach(() => {
		onOpenChange = jest.fn();
		jest.spyOn(window, "matchMedia").mockImplementation(
			(query) =>
				({
					matches: true,
					media: query,
					addEventListener: () => {},
					removeEventListener: () => {},
				}) as unknown as MediaQueryList,
		);
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	it("does not toggle on a Mod+B someone already handled", () => {
		render(createElement(SidebarProvider, { open: false, onOpenChange }));

		pressModB(true);
		expect(onOpenChange).not.toHaveBeenCalled();

		pressModB(false);
		expect(onOpenChange).toHaveBeenCalledWith(true);
	});

	it("keeps the guard when another provider unmounts", () => {
		render(createElement(SidebarProvider, { open: false, onOpenChange }));
		const other = render(createElement(SidebarProvider, { open: false }));
		other.unmount();

		pressModB(true);
		expect(onOpenChange).not.toHaveBeenCalled();
	});
});
