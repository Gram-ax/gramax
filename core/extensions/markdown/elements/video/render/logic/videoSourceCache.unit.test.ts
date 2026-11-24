/** @jest-environment node */
import { ticketSource } from "@ext/media/model/VideoSource";
import { cacheVideoSource, getCachedVideoSource } from "./videoSourceCache";

const URL = "gx-media://localhost/v/a.b";
const NOW = Date.parse("2026-10-07T12:00:00Z");
const IN_HALF_AN_HOUR = NOW + 30 * 60 * 1000;
const TWO_MINUTES = 2 * 60 * 1000;

const clock = jest.spyOn(Date, "now");

beforeEach(() => clock.mockReturnValue(NOW));
afterAll(() => clock.mockRestore());

describe("videoSourceCache", () => {
	it("keeps a ticket link until two minutes before it expires: a load started later would outlive it", () => {
		cacheVideoSource("ranged", ticketSource(URL, IN_HALF_AN_HOUR, false));

		clock.mockReturnValue(IN_HALF_AN_HOUR - TWO_MINUTES - 1);
		expect(getCachedVideoSource("ranged")).toEqual(ticketSource(URL, IN_HALF_AN_HOUR, false));

		clock.mockReturnValue(IN_HALF_AN_HOUR - TWO_MINUTES);
		expect(getCachedVideoSource("ranged")).toBeNull();
	});

	it("keeps a link to a file, which does not expire", () => {
		cacheVideoSource("file", { kind: "file", url: "gx-media://localhost/f/id" });
		expect(getCachedVideoSource("file")).toEqual({ kind: "file", url: "gx-media://localhost/f/id" });
	});

	it("asks again for a link left for the reader's play", () => {
		cacheVideoSource("pulled", ticketSource(URL, IN_HALF_AN_HOUR, true));
		expect(getCachedVideoSource("pulled")).toBeNull();
	});
});
