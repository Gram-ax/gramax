/** biome-ignore-all lint/style/useNamingConvention: __esModule is the jest default-export mock convention */

import { act, renderHook } from "@testing-library/react";

jest.mock("@ext/settings/logic/hooks", () => ({ useSetting: () => [0.5, jest.fn()] }));
jest.mock("@ext/git/core/Diff/logic/getReactNodeRenderers", () => ({
	getReactNodeRenderers: () => ({ paragraph: () => null }),
}));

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
	// The hand-over is deferred, and the recompute it triggers reads the editor's schema. Over a
	// destroyed editor that is a throw out of a microtask, which no test would be blamed for.
	it("does not recompute diff options after the editor is destroyed", async () => {
		const { result } = renderHook(() => useDiffExtensions({ enabled: false, isLeftPinned: true }));
		const setDiffOptions = jest.fn();
		const editor = {
			commands: { setDiffBaseline: jest.fn(), setDiffEnabled: jest.fn(), setDiffOptions },
			extensionManager: { extensions: [{ name: "diff", options: {} }] },
			isDestroyed: false,
		} as never as { isDestroyed: boolean };
		result.current.onEditorCreate(editor as never);

		result.current.updateDiffOptions({ baseline: { type: "doc" }, enabled: true });
		editor.isDestroyed = true;
		await act(() => new Promise((resolve) => setTimeout(resolve, 10)));

		expect(setDiffOptions).not.toHaveBeenCalled();
	});

	it("keeps the full option state while recomputing synchronously", () => {
		const setDiffBaseline = jest.fn();
		const setDiffEnabled = jest.fn();
		const options = {};
		const editor = {
			isDestroyed: false,
			commands: { setDiffBaseline, setDiffEnabled, setDiffOptions: jest.fn() },
			extensionManager: { extensions: [{ name: "diff", options }] },
		} as never;
		const { result } = renderHook(() => useDiffExtensions({ enabled: false, isLeftPinned: true }));
		result.current.onEditorCreate(editor);

		result.current.updateDiffOptions({ enabled: true, baseline: { type: "doc" } });
		expect(options).toEqual(
			expect.objectContaining({ enabled: true, baseline: { type: "doc" }, sensitivity: 0.5, debounceMs: 0.5 }),
		);

		// The library reads baseline from options only on creation; a live plugin needs the command.
		expect(setDiffBaseline).toHaveBeenCalledWith({ type: "doc" });
		expect(setDiffEnabled).toHaveBeenCalledWith(true);

		// A setting the extension reads for itself: re-arming the baseline here would recompute the whole
		// comparison on every slider tick and on every renderer swap.
		result.current.updateDiffOptions({ debounceMs: 900 });
		expect(options).toEqual(expect.objectContaining({ enabled: true, baseline: { type: "doc" }, debounceMs: 900 }));
		expect(setDiffBaseline).toHaveBeenCalledTimes(1);
		expect(setDiffEnabled).toHaveBeenCalledTimes(1);
	});

	it("hands the whole option set over when the comparison is switched", async () => {
		const setDiffOptions = jest.fn();
		const editor = {
			isDestroyed: false,
			commands: { setDiffBaseline: jest.fn(), setDiffEnabled: jest.fn(), setDiffOptions },
			extensionManager: { extensions: [{ name: "diff", options: {} }] },
		} as never;
		const { result } = renderHook(() => useDiffExtensions({ enabled: false, isLeftPinned: true }));
		result.current.onEditorCreate(editor);

		result.current.updateDiffOptions({ baseline: { type: "doc" }, enabled: true });
		result.current.updateDiffOptions({ baseline: { type: "doc" } });
		await Promise.resolve();

		// On the toggle alone: the command leaves a deferred dispatch nothing can cancel, and calling
		// it for every baseline would keep that armed for as long as the comparison is open.
		expect(setDiffOptions).toHaveBeenCalledTimes(1);
		expect(setDiffOptions).toHaveBeenCalledWith(expect.objectContaining({ enabled: true }));
	});
});
