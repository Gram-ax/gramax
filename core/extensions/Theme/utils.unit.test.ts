import { cachedSettingsStore } from "@ext/settings/logic/cachedSettingsStore";
import Theme, { SYSTEM_THEME, type ThemeSetting } from "@ext/Theme/Theme";
import { useTheme } from "@ext/Theme/useTheme";
import { useApplyTheme } from "@ext/Theme/utils";
import { act, renderHook } from "@testing-library/react";

const fakeOsTheme = (initial: Theme) => {
	let current = initial;
	const listeners = new Set<() => void>();
	const query = {
		get matches() {
			return current === Theme.dark;
		},
		addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
		removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
	};
	window.matchMedia = jest.fn(() => query) as unknown as typeof window.matchMedia;

	return {
		switchTo: (next: Theme) => {
			current = next;
			act(() => listeners.forEach((listener) => listener()));
		},
		listenerCount: () => listeners.size,
	};
};

const chooseTheme = (setting: ThemeSetting) => act(() => cachedSettingsStore.getState().set("general.theme", setting));

const appliedTheme = () => document.documentElement.className;

describe("System theme", () => {
	afterEach(() => chooseTheme(Theme.light));

	it("takes the OS theme when the app starts", () => {
		fakeOsTheme(Theme.dark);
		chooseTheme(SYSTEM_THEME);

		renderHook(() => useApplyTheme());

		expect(appliedTheme()).toBe(Theme.dark);
	});

	it("follows the OS theme while the app is open", () => {
		const os = fakeOsTheme(Theme.light);
		chooseTheme(SYSTEM_THEME);
		const { result } = renderHook(() => {
			useApplyTheme();
			return useTheme();
		});

		os.switchTo(Theme.dark);

		expect(appliedTheme()).toBe(Theme.dark);
		expect(result.current).toBe(Theme.dark);
	});

	it("is applied as soon as it is chosen", () => {
		fakeOsTheme(Theme.dark);
		chooseTheme(Theme.light);
		const { result } = renderHook(() => {
			useApplyTheme();
			return useTheme();
		});

		chooseTheme(SYSTEM_THEME);

		expect(appliedTheme()).toBe(Theme.dark);
		expect(result.current).toBe(Theme.dark);
	});

	it("stops listening to the OS once the app is closed", () => {
		const os = fakeOsTheme(Theme.dark);
		chooseTheme(SYSTEM_THEME);
		const { unmount } = renderHook(() => {
			useApplyTheme();
			return useTheme();
		});

		unmount();

		expect(os.listenerCount()).toBe(0);
	});
});

describe("Light and dark themes", () => {
	it("ignore the OS theme", () => {
		const os = fakeOsTheme(Theme.dark);
		chooseTheme(Theme.light);
		const { result } = renderHook(() => {
			useApplyTheme();
			return useTheme();
		});

		os.switchTo(Theme.dark);

		expect(appliedTheme()).toBe(Theme.light);
		expect(result.current).toBe(Theme.light);
	});
});
