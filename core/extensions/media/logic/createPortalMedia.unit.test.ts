/** @jest-environment node */
import type Logger from "@ext/loggers/Logger";
import createPortalMedia from "@ext/media/logic/createPortalMedia";

const logger = { logWarning: jest.fn(), logError: jest.fn() } as unknown as Logger;

afterEach(() => {
	delete process.env.MEDIA_RANGE_WINDOW_MB;
});

describe("createPortalMedia", () => {
	it("refuses to start on a media variable it cannot read, naming it", async () => {
		process.env.MEDIA_RANGE_WINDOW_MB = "eight";

		await expect(createPortalMedia(logger)).rejects.toThrow(
			'MEDIA_RANGE_WINDOW_MB must be an integer of at least 1, got "eight"',
		);
	});
});
