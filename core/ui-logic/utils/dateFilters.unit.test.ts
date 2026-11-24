import { RevisionDateFilter } from "@ext/git/actions/Revisions/components/RevisionsTab/Filters/RevisionDateFilter";
import UiLanguage from "@ext/localization/core/model/Language";
import { ReviewDateFilter } from "@ext/review/components/Filters/ReviewDateFilter";
import { cachedSettingsStore, getCachedSetting } from "@ext/settings/logic/cachedSettingsStore";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { createElement } from "react";

jest.mock("@ext/git/actions/Branch/components/useGitCommitRange", () => () => ({ available: undefined }));

describe.each([
	["history", RevisionDateFilter],
	["review", ReviewDateFilter],
] as const)("%s date filter", (_name, Filter) => {
	const DateTimeFormat = Intl.DateTimeFormat;
	const originalLanguage = getCachedSetting("general.language");

	beforeEach(() => {
		cachedSettingsStore.getState().set("general.language", UiLanguage.ru);
		jest.spyOn(Intl, "DateTimeFormat").mockImplementation(
			(locale, options) => new DateTimeFormat(locale ?? "en-US", options),
		);
	});

	afterEach(() => {
		cleanup();
		jest.restoreAllMocks();
		cachedSettingsStore.getState().set("general.language", originalLanguage);
	});

	test("matches the Russian placeholder to the browser format and preserves the selected range", () => {
		const onChange = jest.fn();
		const view = render(createElement(Filter, { value: { from: undefined }, onChange }));
		expect(view.getByRole("button", { name: "мм/дд/гг — мм/дд/гг" })).toBeTruthy();

		const value = { from: new Date("2026-09-01T00:00:00"), to: new Date("2026-09-08T23:59:59.999") };
		view.rerender(createElement(Filter, { value, onChange }));
		expect(view.getByRole("button", { name: "09/01/26 — 09/08/26" })).toBeTruthy();

		cachedSettingsStore.getState().set("general.language", UiLanguage.en);
		view.rerender(createElement(Filter, { value, onChange }));
		expect(view.getByRole("button", { name: "09/01/26 — 09/08/26" })).toBeTruthy();
		expect(onChange).not.toHaveBeenCalled();
	});

	test("selecting Today still emits whole-day boundaries", () => {
		const onChange = jest.fn();
		const view = render(createElement(Filter, { value: { from: undefined }, onChange }));
		const now = new Date();
		fireEvent.click(view.getByRole("radio", { name: "Сегодня" }));
		expect(onChange).toHaveBeenCalledWith({
			from: new Date(new Date(now).setHours(0, 0, 0, 0)),
			to: new Date(new Date(now).setHours(23, 59, 59, 999)),
		});
	});
});
