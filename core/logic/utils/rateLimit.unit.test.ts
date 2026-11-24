import { createRateLimiter } from "./rateLimit";

describe("createRateLimiter", () => {
	it("allows up to the limit within a window and rejects the rest", () => {
		const allow = createRateLimiter(2);
		expect(allow("ip", 0)).toBe(true);
		expect(allow("ip", 1)).toBe(true);
		expect(allow("ip", 2)).toBe(false);
	});

	it("counts keys separately", () => {
		const allow = createRateLimiter(1);
		expect(allow("a", 0)).toBe(true);
		expect(allow("b", 0)).toBe(true);
		expect(allow("a", 1)).toBe(false);
	});

	it("starts a new window after a minute", () => {
		const allow = createRateLimiter(1);
		expect(allow("ip", 0)).toBe(true);
		expect(allow("ip", 59_999)).toBe(false);
		expect(allow("ip", 60_000)).toBe(true);
	});

	it("evicts the oldest key instead of growing past the tracked-keys cap", () => {
		const allow = createRateLimiter(1);
		expect(allow("first", 0)).toBe(true);
		expect(allow("first", 0)).toBe(false);
		for (let i = 0; i < 10_000; i++) allow(`key-${i}`, 1);
		expect(allow("first", 2)).toBe(true);
	});
});
