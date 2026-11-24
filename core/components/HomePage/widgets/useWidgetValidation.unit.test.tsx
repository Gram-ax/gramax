import type { ContentWidgetLayoutItem } from "@ext/workspace/WorkspaceConfig";
import { act, renderHook } from "@testing-library/react";
import { useWidgetValidation } from "./useWidgetValidation";
import { validateWidget } from "./validateWidget";

jest.mock("./validateWidget", () => ({
	validateWidget: jest.fn(jest.requireActual("./validateWidget").validateWidget),
}));
const widget: ContentWidgetLayoutItem = {
	type: "widget",
	widget: "content",
	id: "12345678-1234-1234-1234-123456789abc",
	w: 2,
	h: 4,
	props: { document: { type: "doc", content: [{ type: "paragraph" }] } },
};
beforeEach(() => {
	jest.useFakeTimers();
	jest.mocked(validateWidget).mockClear();
});
afterEach(() => jest.useRealTimers());
const documentChecks = () =>
	jest
		.mocked(validateWidget)
		.mock.calls.filter(([value]) => value.widget === "content" && value.props.document !== undefined);
test("validates the document after typing pauses and clears stale errors after correction", () => {
	const { result, rerender } = renderHook(({ value }) => useWidgetValidation(value), {
		initialProps: { value: widget },
	});
	for (let i = 0; i < 5; i++) {
		rerender({ value: { ...widget, props: { document: { type: "doc", content: [{ type: "script" }] } } } });
		act(() => jest.advanceTimersByTime(50));
	}
	expect(documentChecks()).toHaveLength(0);
	act(() => jest.advanceTimersByTime(200));
	expect(documentChecks()).toHaveLength(1);
	expect(result.current).toBe("document");
	rerender({ value: widget });
	act(() => jest.advanceTimersByTime(200));
	expect(result.current).toBeNull();
});
test("checks dimensions immediately and cancels pending work on unmount", () => {
	const { result, unmount } = renderHook(() => useWidgetValidation({ ...widget, w: 0 }));
	expect(result.current).toBe("size");
	unmount();
	act(() => jest.advanceTimersByTime(250));
	expect(documentChecks()).toHaveLength(0);
});
