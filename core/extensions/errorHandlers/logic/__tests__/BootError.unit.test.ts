import annotateBootEvent from "../annotateBootEvent";
import BootError, { type BootReportInput } from "../BootError";
import formatBootReport from "../formatBootReport";

const input: BootReportInput = {
	reason: "network",
	stage: "download",
	durations: { download: 8420 },
	downloaded: 612_000,
	downloadTotal: 8_402_808,
	output: [],
	attempt: 2,
	version: "2026.10.1",
	userAgent: "Mozilla/5.0 (iPhone)",
	hardwareConcurrency: 6,
};

describe("BootError", () => {
	test("gets a short code of its own when it is created", () => {
		const error = new BootError(input);
		expect(error.reference).toMatch(/^[0-9A-F]{8}$/);
		expect(error.report.reference).toBe(error.reference);
		expect(new BootError(input).reference).not.toBe(error.reference);
	});

	test("has the code in its message, so a text search finds the event", () => {
		const error = new BootError(input);
		expect(error.message).toBe(`app boot failed: network [${error.reference}]`);
	});

	test("the copied record and the Bugsnag event carry the same code", () => {
		const error = new BootError(input);
		const event = { groupingHash: undefined as string | undefined, addMetadata: jest.fn() };
		annotateBootEvent(event, error);

		const [section, data] = event.addMetadata.mock.calls[0];
		expect(section).toBe("boot");
		expect(data.reference).toBe(error.reference);
		expect(data.details).toBe(formatBootReport(error.report));
		expect(data.details.split("\n")[0]).toBe(`Reference: ${error.reference}`);
		expect(data).toMatchObject({ reason: "network", stage: "download", version: "2026.10.1", attempt: 2 });
	});

	test("groups events by reason, not by person", () => {
		const event = { groupingHash: undefined as string | undefined, addMetadata: jest.fn() };
		annotateBootEvent(event, new BootError({ ...input, reason: "memory" }));
		expect(event.groupingHash).toBe("boot: memory");
	});
});
