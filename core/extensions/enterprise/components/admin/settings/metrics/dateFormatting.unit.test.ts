import UiLanguage from "@ext/localization/core/model/Language";
import { cachedSettingsStore, getCachedSetting } from "@ext/settings/logic/cachedSettingsStore";
import { formatDateForAxis } from "./components/chart/chartUtils";
import { getDisplayText } from "./utils";

describe("metrics date presentation", () => {
	const DateTimeFormat = Intl.DateTimeFormat;
	const originalLanguage = getCachedSetting("general.language");

	beforeEach(() => {
		cachedSettingsStore.getState().set("general.language", UiLanguage.ru);
		jest.spyOn(Intl, "DateTimeFormat").mockImplementation(
			(locale, options) => new DateTimeFormat(locale ?? "en-US", options),
		);
	});

	afterEach(() => {
		jest.restoreAllMocks();
		cachedSettingsStore.getState().set("general.language", originalLanguage);
	});

	test("axis labels follow the system format while keeping their precision", () => {
		expect(formatDateForAxis("2026-09-08", "daily")).toBe("09/08");
		expect(formatDateForAxis("2026-09-08", "weekly")).toBe("Sep 08");
		expect(formatDateForAxis("2026-09-08", "monthly")).toBe("Sep 2026");
	});

	test("the caption keeps its UI language and exclusive end-date semantics", () => {
		expect(getDisplayText("2026-09-01", "2026-09-09")).toBe("Данные за 09/01 - 09/08/2026");
	});
});
