import UiLanguage from "@ext/localization/core/model/Language";
import { formatGanttDay, getGanttText } from "./renderGanttSvg";

let mockLanguage = UiLanguage.ru;

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
	getCurrentLanguage: () => mockLanguage,
}));

const date = new Date(2026, 9, 19);

describe("Gantt dates", () => {
	const DateTimeFormat = Intl.DateTimeFormat;

	afterEach(() => jest.restoreAllMocks());

	test("uses the user's system locale when the interface language differs", () => {
		jest.spyOn(Intl, "DateTimeFormat").mockImplementation(
			(locale, options) => new DateTimeFormat(locale ?? "ru-RU", options),
		);
		mockLanguage = UiLanguage.en;
		const text = getGanttText();

		expect([formatGanttDay(date), text.day(date), text.month(date), text.shortMonth(date)]).toEqual([
			"19.10",
			"19.10",
			"Октябрь 2026",
			"Окт",
		]);
	});
});
