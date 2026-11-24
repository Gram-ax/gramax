import { SETTINGS_STORAGE_KEY } from "@ext/settings/logic/cachedSettingsStore";
import { getSsrTheme } from "./getSsrTheme";

const cookie = (theme: string) =>
	`${SETTINGS_STORAGE_KEY}=${encodeURIComponent(JSON.stringify({ state: { values: { general: { theme } } }, version: 1 }))}`;

describe("getSsrTheme", () => {
	test("takes the theme from the settings cookie", () => {
		expect(getSsrTheme(cookie("dark"), undefined)).toBe("dark");
	});

	test("cookie wins over server settings", () => {
		expect(getSsrTheme(`a=b; ${cookie("dark")}`, "light")).toBe("dark");
	});

	test("falls back to server settings without a cookie", () => {
		expect(getSsrTheme(undefined, "dark")).toBe("dark");
	});

	test("falls back to light for garbage", () => {
		expect(getSsrTheme(`${SETTINGS_STORAGE_KEY}=%7Bbroken`, "neon")).toBe("light");
	});
});
