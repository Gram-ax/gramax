import { confirmsCaptionRemoval } from "@core-ui/toggleSignature";

describe("confirmsCaptionRemoval", () => {
	it("asks before turning off a caption that has text", () => {
		expect(confirmsCaptionRemoval(true, "A cat")).toBe(true);
	});

	it("turns off an empty or blank caption without asking", () => {
		expect(confirmsCaptionRemoval(true, "")).toBe(false);
		expect(confirmsCaptionRemoval(true, "   ")).toBe(false);
		expect(confirmsCaptionRemoval(true, null)).toBe(false);
	});

	it("turns a caption on without asking", () => {
		expect(confirmsCaptionRemoval(false, "A cat")).toBe(false);
	});
});
