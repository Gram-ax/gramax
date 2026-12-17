import { attemptDuration, formatDuration } from "./attemptDuration";
import { median } from "./testKpis";

it("measures manual completion and timeout by the stored completion deadline", () => {
	const startedAt = new Date("2026-11-01T10:00:00Z");
	expect(attemptDuration({ startedAt, createdAt: new Date("2026-11-01T10:01:00Z") })).toBe(60);
	// A result materialized the following day still stores its deadline as createdAt.
	expect(attemptDuration({ startedAt, createdAt: new Date("2026-11-01T10:03:00Z") })).toBe(180);
	expect(attemptDuration({ startedAt: null, createdAt: new Date() })).toBeNull();
});
it("excludes historic durations and reuses the score median", () => {
	expect(median([60, 120, 180])).toBe(120);
	expect(median([60, 120])).toBe(90);
	expect(median([])).toBeNull();
	expect(formatDuration(null)).toBe("—");
	expect(formatDuration(90)).toBe("1:30");
	expect(formatDuration(3601)).toBe("60:01");
});
