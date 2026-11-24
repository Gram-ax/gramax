import { act, fireEvent, render, screen } from "@testing-library/react";
import { updateCheck, updateTakeStartupError } from "../window/commands";
import UpdateChecker from "./UpdateChecker";

// Tauri IPC is not available in jsdom: the update commands are replaced at that boundary.
jest.mock("../window/commands", () => ({
	updateCheck: jest.fn().mockResolvedValue("up-to-date"),
	updateInstall: jest.fn(),
	updateIsReady: jest.fn().mockResolvedValue(false),
	updateScheduleSet: jest.fn().mockResolvedValue(undefined),
	updateTakeStartupError: jest.fn(),
}));
const listeners: Record<string, (event: { payload: unknown }) => void> = {};

jest.mock("@tauri-apps/api/webviewWindow", () => ({
	getCurrentWebviewWindow: () => ({
		listen: (name: string, handler: (event: { payload: unknown }) => void) => {
			listeners[name] = handler;
			return Promise.resolve(() => {});
		},
	}),
}));
jest.mock("@ext/localization/locale/translate", () => (key: string) => key);
// jsdom has no BroadcastChannel; the update events between windows are not under test here.
jest.mock("./updateEvents", () => ({
	...jest.requireActual("./updateEvents"),
	createUpdateEventsChannel: () => ({ postMessage: jest.fn(), addEventListener: jest.fn() }),
}));

describe("UpdateChecker", () => {
	const takeStartupError = updateTakeStartupError as jest.MockedFunction<typeof updateTakeStartupError>;

	it("shows the install error left by the launch", async () => {
		takeStartupError.mockResolvedValue({
			code: "not-installed",
			message: "the downloaded update was not installed",
			src: null,
		});

		render(<UpdateChecker />);

		expect(await screen.findByText("app.update.error")).toBeTruthy();
	});

	it("keeps the launch error when the launch check announces the same update", async () => {
		takeStartupError.mockResolvedValue({
			code: "not-installed",
			message: "the downloaded update was not installed",
			src: null,
		});

		render(<UpdateChecker />);
		await screen.findByText("app.update.error");
		act(() => listeners["update:ready"]({ payload: null }));

		expect(screen.getByText("app.update.error")).toBeTruthy();
		expect(screen.queryByText("app.update.available")).toBeNull();
	});

	it("shows nothing when the launch left no error", async () => {
		takeStartupError.mockResolvedValue(null);

		const { container } = render(<UpdateChecker />);

		await Promise.resolve();
		expect(takeStartupError).toHaveBeenCalled();
		expect(container.textContent).toBe("");
	});

	it("checks for the update manually when the announced one was never downloaded", async () => {
		takeStartupError.mockResolvedValue(null);
		const check = updateCheck as jest.MockedFunction<typeof updateCheck>;
		check.mockClear();

		const { container } = render(<UpdateChecker />);
		await act(() => Promise.resolve());
		act(() => listeners["update:incoming"]({ payload: { version: "2026.11.1", pubDate: "2026-11-01" } }));
		await screen.findByText("app.update.available");
		const refresh = container.querySelector(".lucide-refresh-ccw").closest("button");
		await act(async () => fireEvent.click(refresh));

		expect(check).toHaveBeenCalledWith(true, { manual: true });
	});
});
