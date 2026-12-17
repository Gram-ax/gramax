import { defaultForm, formOf, runAtError } from "./scheduleForm";

describe("schedule form", () => {
	it("starts tomorrow at nine on the viewer's clock", () => {
		const lateEvening = new Date(2026, 9, 23, 23, 30);
		expect(defaultForm(lateEvening)).toEqual({ runAt: new Date(2026, 9, 24, 9, 0), message: "" });
	});

	it("reads the moment and the message of a schedule", () => {
		expect(formOf({ runAt: "2026-12-20T06:00:00.000Z", message: null } as never)).toEqual({
			runAt: new Date("2026-12-20T06:00:00.000Z"),
			message: "",
		});
	});

	it("names what is wrong with the moment", () => {
		const now = new Date("2026-10-23T12:40:00.000Z");
		expect(runAtError(null, now)).toBe("empty-time");
		expect(runAtError(now, now)).toBe("past-time");
		expect(runAtError(new Date("2026-10-23T12:41:00.000Z"), now)).toBeNull();
	});
});
