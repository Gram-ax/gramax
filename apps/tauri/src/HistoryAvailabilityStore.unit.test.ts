import { useHistoryAvailabilityStore, watchHistoryAvailability } from "./HistoryAvailabilityStore";
import { historyBackForwardCanGo } from "./window/commands";

// The webview history lives behind Tauri IPC, which jsdom does not have.
jest.mock("./window/commands", () => ({ historyBackForwardCanGo: jest.fn() }));

const canGo = historyBackForwardCanGo as jest.MockedFunction<typeof historyBackForwardCanGo>;

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const availability = () => {
	const { canGoBack, canGoForward } = useHistoryAvailabilityStore.getState();
	return { canGoBack, canGoForward };
};

describe("HistoryAvailabilityStore", () => {
	beforeEach(() => {
		canGo.mockReset();
		useHistoryAvailabilityStore.setState({ canGoBack: false, canGoForward: false });
	});

	it("keeps availability in sync with the webview history", async () => {
		canGo
			.mockResolvedValueOnce([true, true])
			.mockResolvedValueOnce([true, false])
			.mockResolvedValueOnce([false, true])
			.mockResolvedValueOnce([false, false]);

		watchHistoryAvailability();
		await settle();
		expect(availability()).toEqual({ canGoBack: true, canGoForward: true });

		window.onNavigate("/next-article");
		await settle();
		expect(availability()).toEqual({ canGoBack: true, canGoForward: false });

		window.dispatchEvent(new PopStateEvent("popstate"));
		await settle();
		expect(availability()).toEqual({ canGoBack: false, canGoForward: true });

		window.dispatchEvent(new Event("pushState"));
		await settle();
		expect(availability()).toEqual({ canGoBack: false, canGoForward: false });
	});

	it("keeps the newest answer when replies arrive out of order", async () => {
		let answerOlder: (value: [boolean, boolean]) => void;
		let answerNewer: (value: [boolean, boolean]) => void;
		canGo
			.mockReturnValueOnce(new Promise((resolve) => (answerOlder = resolve)))
			.mockReturnValueOnce(new Promise((resolve) => (answerNewer = resolve)));

		const { refresh } = useHistoryAvailabilityStore.getState();
		const older = refresh();
		const newer = refresh();
		answerNewer([true, false]);
		await newer;
		answerOlder([false, true]);
		await older;

		expect(availability()).toEqual({ canGoBack: true, canGoForward: false });
	});
});
