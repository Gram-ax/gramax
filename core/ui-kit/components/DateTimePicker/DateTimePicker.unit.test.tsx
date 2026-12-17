import { fireEvent, render, screen } from "@testing-library/react";
import { DateTimePicker } from "./DateTimePicker";

jest.mock("@ui-kit/Calendar", () => ({ Calendar: () => null }));

describe("DateTimePicker", () => {
	it("hands out the moment the typed time names on its zone's clock, and nothing while the time is empty", () => {
		const onChange = jest.fn();
		render(
			<DateTimePicker
				id="at"
				onChange={onChange}
				timeZone="Asia/Yekaterinburg"
				value={new Date("2026-12-20T04:00:00.000Z")}
			/>,
		);
		const time = document.getElementById("at") as HTMLInputElement;
		expect(time.value).toBe("09:00");
		fireEvent.change(time, { target: { value: "10:30" } });
		expect(onChange).toHaveBeenLastCalledWith(new Date("2026-12-20T05:30:00.000Z"));
		fireEvent.change(time, { target: { value: "" } });
		expect(onChange).toHaveBeenLastCalledWith(null);
		expect(screen.getByText(/20\.12\.2026|12\/20\/2026/)).toBeTruthy();
	});

	it("shows a moment with seconds as its minute instead of re-rendering without end", () => {
		render(
			<DateTimePicker
				id="at"
				onChange={jest.fn()}
				timeZone="Asia/Yekaterinburg"
				value={new Date("2026-12-20T04:00:30.000Z")}
			/>,
		);
		expect((document.getElementById("at") as HTMLInputElement).value).toBe("09:00");
	});

	it.each(["2026-11-01T05:30:00.000Z", "2026-11-01T06:30:00.000Z"])(
		"shows either 01:30 of a night the clocks go back (%s) instead of re-rendering without end",
		(moment) => {
			render(
				<DateTimePicker id="at" onChange={jest.fn()} timeZone="America/New_York" value={new Date(moment)} />,
			);
			expect((document.getElementById("at") as HTMLInputElement).value).toBe("01:30");
		},
	);
});
