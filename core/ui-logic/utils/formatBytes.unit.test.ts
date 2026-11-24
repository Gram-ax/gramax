import { formatBytes, formatSpeed } from "@core-ui/utils/formatBytes";
import UiLanguage from "@ext/localization/core/model/Language";
import { cachedSettingsStore, getCachedSetting } from "@ext/settings/logic/cachedSettingsStore";

describe("formatBytes helpers", () => {
	const originalLanguage = getCachedSetting("general.language");

	beforeEach(() => cachedSettingsStore.getState().set("general.language", UiLanguage.ru));
	afterEach(() => cachedSettingsStore.getState().set("general.language", originalLanguage));

	describe("formatSpeed", () => {
		it.each([
			[512, "512.00 Б/с"],
			[1536, "1.50 КБ/с"],
			[2306867, "2.20 МБ/с"],
		])("writes %d bytes per second as %s", (bytesPerSecond, text) => {
			expect(formatSpeed(bytesPerSecond)).toBe(text);
		});

		it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, undefined])(
			"writes nothing for the speed %p",
			(bytesPerSecond) => {
				expect(formatSpeed(bytesPerSecond)).toBe("");
			},
		);

		it("follows the interface language", () => {
			cachedSettingsStore.getState().set("general.language", UiLanguage.en);

			expect(formatSpeed(1536)).toBe("1.50 KB/s");
		});
	});

	describe("formatBytes", () => {
		it.each([
			[0, "0 Б"],
			[13002342, "12.4 МБ"],
			[50331648, "48 МБ"],
		])("writes %d bytes as %s", (bytes, text) => {
			expect(formatBytes(bytes)).toBe(text);
		});
	});
});
