import { act, renderHook } from "@testing-library/react";
import { useSuggestionsDraft } from "../useSuggestionsDraft";

const saved = { enabled: true, limit: 5, minUsers: 2, days: 30 };

describe("useSuggestionsDraft", () => {
	it("gives back the saved settings until something is changed", () => {
		const { result } = renderHook(() => useSuggestionsDraft(saved));

		expect(result.current.settings).toEqual(saved);
		expect(result.current.invalid.size).toBe(0);
	});

	it("takes the switch and the typed numbers", () => {
		const { result } = renderHook(() => useSuggestionsDraft(saved));

		act(() => {
			result.current.setEnabled(false);
			result.current.setNumber("days", "7");
		});

		expect(result.current.settings).toEqual({ ...saved, enabled: false, days: 7 });
	});

	it.each([
		["limit", "0"],
		["limit", "11"],
		["minUsers", "1"],
		["days", "366"],
		["days", "1.5"],
		["days", ""],
	] as const)("marks %s = «%s» as out of range", (key, text) => {
		const { result } = renderHook(() => useSuggestionsDraft(saved));

		act(() => result.current.setNumber(key, text));

		expect([...result.current.invalid]).toEqual([key]);
	});

	it("puts back the saved value of a wrong number when the section is turned off, and keeps the right ones", () => {
		const { result } = renderHook(() => useSuggestionsDraft(saved));
		act(() => {
			result.current.setNumber("minUsers", "1");
			result.current.setNumber("days", "7");
		});

		act(() => result.current.setEnabled(false));

		expect(result.current.invalid.size).toBe(0);
		expect(result.current.settings).toEqual({ ...saved, enabled: false, days: 7 });
	});

	it("returns to the saved settings on discard", () => {
		const { result } = renderHook(() => useSuggestionsDraft(saved));
		act(() => result.current.setNumber("limit", "9"));

		act(() => result.current.discard());

		expect(result.current.settings).toEqual(saved);
	});
});
