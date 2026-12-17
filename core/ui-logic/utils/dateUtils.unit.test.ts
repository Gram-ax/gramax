import dateUtils, { DatePreset, shortDateOptions } from "@core-ui/utils/dateUtils";
import UiLanguage from "@ext/localization/core/model/Language";
import { cachedSettingsStore, getCachedSetting } from "@ext/settings/logic/cachedSettingsStore";

describe("system short dates and UI-language full dates and relative labels", () => {
	const DateTimeFormat = Intl.DateTimeFormat;
	const originalLanguage = getCachedSetting("general.language");

	beforeEach(() => {
		jest.useFakeTimers();
		jest.setSystemTime(new Date("2026-09-08T15:05:00"));
		cachedSettingsStore.getState().set("general.language", UiLanguage.en);
		jest.spyOn(Intl, "DateTimeFormat").mockImplementation(
			(locale, options) => new DateTimeFormat(locale ?? "ru-RU", options),
		);
	});

	afterEach(() => {
		cachedSettingsStore.getState().set("general.language", originalLanguage);
		jest.restoreAllMocks();
		jest.useRealTimers();
	});

	test("full dates follow the UI language, independently of the system locale", () => {
		const date = new Date("2026-09-08T15:05:00");
		expect(dateUtils.getDateViewModel(date)).toBe("September 8, 2026, 15:05");
		cachedSettingsStore.getState().set("general.language", UiLanguage.ru);
		expect(dateUtils.getDateViewModel(date)).toBe("8 сентября 2026, 15:05");
	});

	test.each([
		["2026-11-14T00:01:00", "November 14, 2026, 00:01", "14 ноября 2026, 00:01"],
		["2026-11-14T10:01:00", "November 14, 2026, 10:01", "14 ноября 2026, 10:01"],
		["2026-11-14T23:09:00", "November 14, 2026, 23:09", "14 ноября 2026, 23:09"],
	])("full date %s uses 24-hour time without changing the instant", (input, en, ru) => {
		const date = new Date(input);
		const before = date.getTime();
		expect(dateUtils.getDateViewModel(date)).toBe(en);
		cachedSettingsStore.getState().set("general.language", UiLanguage.ru);
		expect(dateUtils.getDateViewModel(date)).toBe(ru);
		expect(date.getTime()).toBe(before);
	});

	test("relative labels keep the UI language", () => {
		expect(dateUtils.getRelativeDateTime(new Date("2026-09-07T15:05:00"))).toBe("yesterday");
		cachedSettingsStore.getState().set("general.language", UiLanguage.ru);
		expect(dateUtils.getRelativeDateTime(new Date("2026-09-07T15:05:00"))).toBe("вчера");
	});

	test("the absolute-date fallback uses the system locale", () => {
		expect(dateUtils.getRelativeDateTime(new Date("2026-09-10T15:05:00"))).toBe("10.09.2026");
	});
});

describe.each([
	{
		locale: "ru-RU",
		date: "08.09.26",
		time: "15:05",
		placeholder: "dd.mm.yy",
		ruPlaceholder: "дд.мм.гг",
		fullYear: "dd.mm.yyyy",
	},
	{
		locale: "en-US",
		date: "09/08/26",
		time: "3:05 PM",
		placeholder: "mm/dd/yy",
		ruPlaceholder: "мм/дд/гг",
		fullYear: "mm/dd/yyyy",
	},
	{
		locale: "en-GB",
		date: "08/09/26",
		time: "15:05",
		placeholder: "dd/mm/yy",
		ruPlaceholder: "дд/мм/гг",
		fullYear: "dd/mm/yyyy",
	},
	{
		locale: "ja-JP",
		date: "26/09/08",
		time: "15:05",
		placeholder: "yy/mm/dd",
		ruPlaceholder: "гг/мм/дд",
		fullYear: "yyyy/mm/dd",
	},
])("date presentation in $locale", ({ locale, date, time, placeholder, ruPlaceholder, fullYear }) => {
	const DateTimeFormat = Intl.DateTimeFormat;
	const originalLanguage = getCachedSetting("general.language");
	const value = new Date("2026-09-08T15:05:09");

	beforeEach(() => {
		cachedSettingsStore.getState().set("general.language", UiLanguage.en);
		jest.spyOn(Intl, "DateTimeFormat").mockImplementation(
			(language, options) => new DateTimeFormat(language ?? locale, options),
		);
	});

	afterEach(() => {
		cachedSettingsStore.getState().set("general.language", originalLanguage);
		jest.restoreAllMocks();
	});

	test("formats short dates and times independently of the UI language", () => {
		for (const language of [UiLanguage.en, UiLanguage.ru]) {
			cachedSettingsStore.getState().set("general.language", language);
			expect(dateUtils.formatDate(value, shortDateOptions)).toBe(date);
			expect(dateUtils.formatDate(value, { hour: "numeric", minute: "2-digit" })).toBe(time);
		}
	});

	test("builds the placeholder in locale order with UI-language tokens", () => {
		expect(dateUtils.getDatePlaceholder()).toBe(placeholder);
		expect(dateUtils.formatShortDateRange()).toBe(`${placeholder} — ${placeholder}`);
		cachedSettingsStore.getState().set("general.language", UiLanguage.ru);
		expect(dateUtils.getDatePlaceholder()).toBe(ruPlaceholder);
		expect(dateUtils.formatShortDateRange({ from: value })).toBe(`${ruPlaceholder} — ${ruPlaceholder}`);
	});

	test("keeps the four-digit year in the placeholder when requested", () => {
		expect(dateUtils.getDatePlaceholder({ ...shortDateOptions, year: "numeric" })).toBe(fullYear);
	});

	test("formats both range endpoints without changing their values", () => {
		const from = new Date("2026-09-08T00:00:00");
		const to = new Date("2026-09-08T23:59:59.999");
		const fromTimestamp = from.getTime();
		const toTimestamp = to.getTime();
		expect(dateUtils.formatShortDateRange({ from, to })).toBe(`${date} — ${date}`);
		expect(from.getTime()).toBe(fromTimestamp);
		expect(to.getTime()).toBe(toTimestamp);
	});
});

describe("date formatting edge cases", () => {
	test("preserves seconds and the configured time zone", () => {
		const DateTimeFormat = Intl.DateTimeFormat;
		const formatter = jest
			.spyOn(Intl, "DateTimeFormat")
			.mockImplementation((locale, options) => new DateTimeFormat(locale ?? "en-GB", options));
		try {
			expect(
				dateUtils.formatDate("2026-09-08T15:05:09Z", {
					year: "numeric",
					month: "2-digit",
					day: "2-digit",
					hour: "2-digit",
					minute: "2-digit",
					second: "2-digit",
					timeZone: "UTC",
				}),
			).toBe("08/09/2026, 15:05:09");
		} finally {
			formatter.mockRestore();
		}
	});

	test("keeps invalid dates from throwing during rendering", () => {
		expect(dateUtils.formatDate("not-a-date")).toBe("Invalid Date");
		expect(dateUtils.getDateViewModel("not-a-date")).toBe("Invalid Date");
	});
});

describe("dateUtils", () => {
	beforeEach(() => {
		jest.useFakeTimers();
		jest.setSystemTime(new Date("2024-03-20T12:00:00"));
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	test("15 seconds ago", () => {
		const date = new Date("2024-03-20T11:59:45");
		const formattedDate = dateUtils.getRelativeDateTime(date);
		expect(formattedDate).toBe("15 seconds ago");
	});

	test("15 minutes ago", () => {
		const date = new Date("2024-03-20T11:45:00");
		const formattedDate = dateUtils.getRelativeDateTime(date);
		expect(formattedDate).toBe("15 minutes ago");
	});

	test("4 hours ago", () => {
		const date = new Date("2024-03-20T08:00:00");
		const formattedDate = dateUtils.getRelativeDateTime(date);
		expect(formattedDate).toBe("4 hours ago");
	});

	describe("days", () => {
		test("yesterday", () => {
			const date = new Date("2024-03-19T12:00:00");
			const formattedDate = dateUtils.getRelativeDateTime(date);
			expect(formattedDate).toBe("yesterday");
		});

		test("2 days ago", () => {
			const date = new Date("2024-03-18T12:00:00");
			const formattedDate = dateUtils.getRelativeDateTime(date);
			expect(formattedDate).toBe("2 days ago");
		});

		test("3 days ago", () => {
			const date = new Date("2024-03-17T12:00:00");
			const formattedDate = dateUtils.getRelativeDateTime(date);
			expect(formattedDate).toBe("3 days ago");
		});
	});

	describe("months", () => {
		test("last month", () => {
			const date = new Date("2024-02-18T12:00:00");
			const formattedDate = dateUtils.getRelativeDateTime(date);
			expect(formattedDate).toBe("last month");
		});

		test("2 months ago", () => {
			const date = new Date("2024-01-18T12:00:00");
			const formattedDate = dateUtils.getRelativeDateTime(date);
			expect(formattedDate).toBe("2 months ago");
		});
	});

	describe("years", () => {
		test("last year", () => {
			const date = new Date("2023-03-20T12:00:00");
			const formattedDate = dateUtils.getRelativeDateTime(date);
			expect(formattedDate).toBe("last year");
		});

		test("2 years ago", () => {
			const date = new Date("2022-03-20T12:00:00");
			const formattedDate = dateUtils.getRelativeDateTime(date);
			expect(formattedDate).toBe("2 years ago");
		});
	});
});

describe("DateUtils presets", () => {
	beforeEach(() => {
		jest.useFakeTimers();
		jest.setSystemTime(new Date("2024-03-20T15:30:00"));
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	describe("getDatePresetRange", () => {
		test("Today: from is start of today, to is end of today", () => {
			const range = dateUtils.getDatePresetRange(DatePreset.Today);
			expect(range.from).toEqual(new Date("2024-03-20T00:00:00.000"));
			expect(range.to).toEqual(new Date("2024-03-20T23:59:59.999"));
		});

		test("Week: from is 6 days ago (start of day), to is end of today", () => {
			const range = dateUtils.getDatePresetRange(DatePreset.Week);
			expect(range.from).toEqual(new Date("2024-03-14T00:00:00.000"));
			expect(range.to).toEqual(new Date("2024-03-20T23:59:59.999"));
		});

		test("Month: from is 29 days ago (start of day), to is end of today", () => {
			const range = dateUtils.getDatePresetRange(DatePreset.Month);
			expect(range.from).toEqual(new Date("2024-02-20T00:00:00.000"));
			expect(range.to).toEqual(new Date("2024-03-20T23:59:59.999"));
		});

		test("AllTime: returns null from and to", () => {
			const range = dateUtils.getDatePresetRange(DatePreset.AllTime);
			expect(range).toEqual({ from: null, to: null });
		});
	});

	describe("detectPreset", () => {
		test("empty range returns AllTime", () => {
			expect(dateUtils.detectPreset({ from: undefined, to: undefined })).toBe(DatePreset.AllTime);
		});

		test("null range returns AllTime", () => {
			expect(dateUtils.detectPreset(null)).toBe(DatePreset.AllTime);
		});

		test("only from set returns undefined", () => {
			expect(dateUtils.detectPreset({ from: new Date("2024-03-20"), to: undefined })).toBeUndefined();
		});

		test("only to set returns undefined", () => {
			expect(dateUtils.detectPreset({ from: undefined, to: new Date("2024-03-20") })).toBeUndefined();
		});

		test("today range detects Today preset", () => {
			const range = dateUtils.getDatePresetRange(DatePreset.Today);
			expect(dateUtils.detectPreset(range)).toBe(DatePreset.Today);
		});

		test("7-day range detects Week preset", () => {
			const range = dateUtils.getDatePresetRange(DatePreset.Week);
			expect(dateUtils.detectPreset(range)).toBe(DatePreset.Week);
		});

		test("30-day range detects Month preset", () => {
			const range = dateUtils.getDatePresetRange(DatePreset.Month);
			expect(dateUtils.detectPreset(range)).toBe(DatePreset.Month);
		});

		test("arbitrary range returns undefined", () => {
			expect(
				dateUtils.detectPreset({ from: new Date("2024-01-01"), to: new Date("2024-02-15") }),
			).toBeUndefined();
		});

		test("7-day range not ending today returns undefined", () => {
			expect(
				dateUtils.detectPreset({ from: new Date("2024-03-07"), to: new Date("2024-03-13") }),
			).toBeUndefined();
		});
	});
});
