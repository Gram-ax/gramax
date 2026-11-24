import type { Environment } from "@app/resolveModule/env";
import type PageDataContext from "@core/Context/PageDataContext";
import IsMacService from "@core-ui/ContextServices/IsMac";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import PlatformService from "@core-ui/ContextServices/PlatformService";
import { render, screen } from "@testing-library/react";
import { useHomeTitlebarOffset } from "./useHomeTitlebarOffset";

interface Scenario {
	platform?: Environment;
	mac?: boolean;
	url?: string;
	enabled?: boolean;
	loggedIn?: boolean;
}

const Offset = () => <output data-testid="offset">{useHomeTitlebarOffset()}</output>;

const ScenarioView = ({ platform = "tauri", mac, url = "", enabled = false, loggedIn = false }: Scenario) => (
	<PlatformService.Provider value={platform}>
		<IsMacService.Provider value={mac}>
			<PageDataContextService.Provider
				value={{ conf: { enterpriseCloud: { url, enabled } }, isLogged: loggedIn } as PageDataContext}
			>
				<Offset />
			</PageDataContextService.Provider>
		</IsMacService.Provider>
	</PlatformService.Provider>
);

const WINDOWS_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36";

describe("homepage titlebar offset", () => {
	afterEach(() => {
		jest.restoreAllMocks();
		delete window.gramaxNativeTitlebar;
	});

	describe("Windows desktop", () => {
		beforeEach(() => {
			jest.spyOn(window.navigator, "userAgent", "get").mockReturnValue(WINDOWS_USER_AGENT);
		});

		it("clears the 36px caption buttons drawn by the page", () => {
			render(<ScenarioView />);
			expect(screen.getByTestId("offset").textContent).toBe("2rem");
		});

		it("clears them in GES Cloud mode too", () => {
			render(<ScenarioView enabled loggedIn url="https://cloud.example" />);
			expect(screen.getByTestId("offset").textContent).toBe("2rem");
		});

		it("adds nothing when the system keeps its own frame", () => {
			window.gramaxNativeTitlebar = true;
			render(<ScenarioView />);
			expect(screen.getByTestId("offset").textContent).toBe("0rem");
		});

		it("adds nothing outside the desktop app", () => {
			render(<ScenarioView platform="web" />);
			expect(screen.getByTestId("offset").textContent).toBe("0rem");
		});
	});

	it("reserves the existing 1rem padding on the regular Mac desktop homepage", () => {
		render(<ScenarioView mac />);
		expect(screen.getByTestId("offset").textContent).toBe("1rem");
	});

	it.each<Environment>(["web", "static", "docportal", "cli", "test"])(
		"does not reserve native titlebar space on %s, even on Mac",
		(platform) => {
			render(<ScenarioView mac platform={platform} />);
			expect(screen.getByTestId("offset").textContent).toBe("0rem");
		},
	);

	it.each([false, undefined])("does not add space when Mac detection is %s", (mac) => {
		render(<ScenarioView mac={mac} />);
		expect(screen.getByTestId("offset").textContent).toBe("0rem");
	});

	it.each<[string, boolean, boolean, string]>([
		["", false, false, "1rem"],
		["", false, true, "1rem"],
		["", true, false, "1rem"],
		["", true, true, "1rem"],
		["https://cloud.example", false, false, "1rem"],
		["https://cloud.example", false, true, "1rem"],
		["https://cloud.example", true, false, "1rem"],
		["https://cloud.example", true, true, "0rem"],
	])("cloud url=%s enabled=%s loggedIn=%s gives %s", (url, enabled, loggedIn, expected) => {
		render(<ScenarioView enabled={enabled} loggedIn={loggedIn} mac url={url} />);
		expect(screen.getByTestId("offset").textContent).toBe(expected);
	});

	it("updates after Mac detection and cloud sign-in/sign-out without retaining a stale offset", () => {
		const { rerender, unmount } = render(<ScenarioView />);
		expect(screen.getByTestId("offset").textContent).toBe("0rem");
		rerender(<ScenarioView mac />);
		expect(screen.getByTestId("offset").textContent).toBe("1rem");
		rerender(<ScenarioView enabled loggedIn mac url="https://cloud.example" />);
		expect(screen.getByTestId("offset").textContent).toBe("0rem");
		rerender(<ScenarioView enabled loggedIn={false} mac url="https://cloud.example" />);
		expect(screen.getByTestId("offset").textContent).toBe("1rem");
		rerender(<ScenarioView mac platform="web" />);
		expect(screen.getByTestId("offset").textContent).toBe("0rem");
		unmount();
	});
});
