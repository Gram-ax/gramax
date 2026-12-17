import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import Date from "./Date";

const DateTimeFormat = Intl.DateTimeFormat;

afterEach(() => jest.restoreAllMocks());

describe("short date with time", () => {
	it.each([
		["Europe/Moscow", "10.12, 01:35"],
		["America/Los_Angeles", "09.12, 14:35"],
		["Asia/Tokyo", "10.12, 07:35"],
	])("uses the user's %s time zone, including a change of day", (timeZone, expected) => {
		jest.spyOn(Intl, "DateTimeFormat").mockImplementation(
			(locale, options) => new DateTimeFormat(locale ?? "ru-RU", { timeZone, ...options }),
		);
		render(
			<TooltipProvider>
				<Date date="2026-12-09T22:35:00Z" short showTime />
			</TooltipProvider>,
		);

		expect(screen.getByText(expected)).toBeTruthy();
	});

	it("keeps existing short dates without time", () => {
		jest.spyOn(Intl, "DateTimeFormat").mockImplementation(
			(locale, options) => new DateTimeFormat(locale ?? "ru-RU", { timeZone: "Europe/Moscow", ...options }),
		);
		render(
			<TooltipProvider>
				<Date date="2026-12-09T22:35:00Z" short />
			</TooltipProvider>,
		);

		expect(screen.getByText("10.12")).toBeTruthy();
	});
});
