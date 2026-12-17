import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { SessionContextUsage } from "./SessionContextUsage";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: () => "tauri",
}));

jest.mock("../store/AgentStore", () => ({
	useActiveSessionUsage: () => ({
		contextWindowTokens: 128_000,
		contextTokensUsed: 32_000,
		contextUsagePercent: 25,
	}),
}));

describe("SessionContextUsage", () => {
	const hadPointerEvent = "PointerEvent" in window;

	beforeAll(() => {
		if (!hadPointerEvent) window.PointerEvent = class extends MouseEvent {} as typeof PointerEvent;
		jest.useFakeTimers();
	});

	afterAll(() => {
		if (!hadPointerEvent) delete (window as { PointerEvent?: typeof PointerEvent }).PointerEvent;
		jest.useRealTimers();
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	const renderUsage = () =>
		render(
			<>
				<div data-testid="outside">Outside</div>
				<SessionContextUsage />
			</>,
		);

	it("opens on hover, stays open when moving onto content, and closes on leave", () => {
		renderUsage();

		const trigger = screen.getByRole("button");
		fireEvent.pointerEnter(trigger, { pointerType: "mouse" });
		act(() => jest.advanceTimersByTime(300));
		const dialog = screen.getByRole("dialog");
		expect(dialog).toBeTruthy();

		fireEvent.pointerLeave(trigger, { pointerType: "mouse" });
		fireEvent.pointerEnter(dialog, { pointerType: "mouse" });
		act(() => jest.advanceTimersByTime(200));
		expect(screen.getByRole("dialog")).toBeTruthy();

		fireEvent.pointerLeave(dialog, { pointerType: "mouse" });
		act(() => jest.advanceTimersByTime(150));
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("opens on click and keeps the popover open when clicking the context ring", () => {
		renderUsage();

		const trigger = screen.getByRole("button");
		fireEvent.click(trigger);
		expect(screen.getByRole("dialog")).toBeTruthy();

		fireEvent.click(trigger);
		expect(screen.getByRole("dialog")).toBeTruthy();
	});

	it("closes the popover when clicking outside", () => {
		renderUsage();

		fireEvent.click(screen.getByRole("button"));
		// Flush Radix DismissableLayer's 0ms timer that attaches the document pointerdown listener.
		act(() => jest.advanceTimersByTime(0));
		expect(screen.getByRole("dialog")).toBeTruthy();

		fireEvent.pointerDown(screen.getByTestId("outside"), { pointerType: "mouse" });
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("closes the popover and opens the context modal when clicking the view context button", () => {
		const addModalSpy = jest.spyOn(ModalToOpenService, "addModal").mockReturnValue("modal-id");
		renderUsage();

		fireEvent.click(screen.getByRole("button"));
		const dialog = screen.getByRole("dialog");
		const viewContextButton = dialog.querySelector("button");
		expect(viewContextButton).toBeTruthy();

		fireEvent.click(viewContextButton as HTMLButtonElement);
		expect(addModalSpy).toHaveBeenCalledWith(ModalToOpen.AgentContextUsageModal, expect.any(Object));
		expect(screen.queryByRole("dialog")).toBeNull();
	});
});
