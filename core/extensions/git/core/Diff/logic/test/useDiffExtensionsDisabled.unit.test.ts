/** biome-ignore-all lint/style/useNamingConvention: __esModule is the jest default-export mock convention */
import { renderHook } from "@testing-library/react";

jest.mock("@ext/settings/logic/hooks", () => ({ useSetting: () => [0.5, jest.fn()] }));
jest.mock("@ext/git/core/Diff/logic/getReactNodeRenderers", () => ({ getReactNodeRenderers: () => ({}) }));

import { useDiffExtensions } from "@ext/git/core/Diff/logic/hooks/useDiffExtensions";

describe("useDiffExtensions disabled", () => {
	it("registers the library extension with enabled: false and no baseline", () => {
		const { result } = renderHook(() => useDiffExtensions({ enabled: false, isLeftPinned: true }));
		const names = result.current.extensions.map((extension) => extension.name);
		expect(names).toEqual(["diffLines", "diff"]);

		const library = result.current.extensions.find((extension) => extension.name === "diff");
		expect(library?.options).toMatchObject({ enabled: false });
		expect(library?.options.baseline).toBeUndefined();
	});

	it("keeps enabled by default for the diff editor", () => {
		const { result } = renderHook(() => useDiffExtensions({ oldContent: { type: "doc" }, isLeftPinned: true }));
		const library = result.current.extensions.find((extension) => extension.name === "diff");
		expect(library?.options).toMatchObject({ enabled: true });
	});
});

describe("useDiffExtensions options owner", () => {
	it("sends the full options on every update so a settings change cannot switch the mode off", () => {
		const setDiffOptions = jest.fn();
		const setDiffBaseline = jest.fn();
		const editor = { isDestroyed: false, commands: { setDiffOptions, setDiffBaseline } } as never;
		const { result } = renderHook(() => useDiffExtensions({ enabled: false, isLeftPinned: true }));
		result.current.onEditorCreate(editor);

		result.current.updateDiffOptions({ enabled: true, baseline: { type: "doc" } });
		expect(setDiffOptions).toHaveBeenLastCalledWith(
			expect.objectContaining({ enabled: true, baseline: { type: "doc" }, sensitivity: 0.5, debounceMs: 0.5 }),
		);

		// The library reads baseline from options only on creation; a live plugin needs the command.
		expect(setDiffBaseline).toHaveBeenCalledWith({ type: "doc" });

		result.current.updateDiffOptions({ debounceMs: 900 });
		expect(setDiffOptions).toHaveBeenLastCalledWith(
			expect.objectContaining({ enabled: true, baseline: { type: "doc" }, debounceMs: 900 }),
		);
		expect(setDiffBaseline).toHaveBeenCalledTimes(1);
	});
});
