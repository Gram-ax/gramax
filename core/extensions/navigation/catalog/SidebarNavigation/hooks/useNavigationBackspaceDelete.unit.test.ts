import {
	NAVIGATION_HOVER_ID_ATTR,
	navigationTreeStore,
} from "@ext/navigation/catalog/SidebarNavigation/store/navigationTreeStore";
import { act, renderHook, waitFor } from "@testing-library/react";
import { link, resetNavigationTreeStore, seedTree } from "./tests/navigationTreeStoreTestUtils";
import { useNavigationBackspaceDelete } from "./useNavigationBackspaceDelete";

const container = document.createElement("div");
const row = document.createElement("button");
row.setAttribute(NAVIGATION_HOVER_ID_ATTR, "a");
container.append(row);
document.body.append(container);

const backspace = () => new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true });

beforeEach(() => {
	resetNavigationTreeStore();
	seedTree([link("a"), link("b")]);
	navigationTreeStore.getState().setMultiSelectEnabled(true);
	navigationTreeStore.setState({ selectedId: "a" });
	row.setAttribute(NAVIGATION_HOVER_ID_ATTR, "a");
	row.focus();
});

describe("useNavigationBackspaceDelete", () => {
	it("deletes the selected row when focus is on another navigation row", async () => {
		navigationTreeStore.setState({ selectedId: "b" });
		const removeItems = jest.fn(async () => true);
		renderHook(() => useNavigationBackspaceDelete({ current: container }, removeItems));

		act(() => row.dispatchEvent(backspace()));

		await waitFor(() => expect(removeItems).toHaveBeenCalledWith([navigationTreeStore.getState().flatIndex.b]));
	});

	it("handles Backspace prevented by the macOS desktop shell", async () => {
		const preventDesktopNavigation = (event: KeyboardEvent) => event.preventDefault();
		window.addEventListener("keydown", preventDesktopNavigation, { capture: true });
		try {
			const removeItems = jest.fn(async () => true);
			renderHook(() => useNavigationBackspaceDelete({ current: container }, removeItems));

			act(() => row.dispatchEvent(backspace()));

			await waitFor(() => expect(removeItems).toHaveBeenCalledWith([navigationTreeStore.getState().flatIndex.a]));
		} finally {
			window.removeEventListener("keydown", preventDesktopNavigation, { capture: true });
		}
	});

	it("deletes the selected row when multi-selection is unavailable", async () => {
		navigationTreeStore.getState().setMultiSelectEnabled(false);
		const removeItems = jest.fn(async () => true);
		renderHook(() => useNavigationBackspaceDelete({ current: container }, removeItems));

		act(() => row.dispatchEvent(backspace()));

		await waitFor(() => expect(removeItems).toHaveBeenCalledWith([navigationTreeStore.getState().flatIndex.a]));
	});

	it("deletes the topmost selected rows in tree order", async () => {
		seedTree([link("section", [link("section/article")]), link("other"), link("last")]);
		navigationTreeStore.setState({
			multiSelectedIds: new Set(["other", "section/article", "section"]),
		});
		row.setAttribute(NAVIGATION_HOVER_ID_ATTR, "last");
		const removeItems = jest.fn(async () => true);
		renderHook(() => useNavigationBackspaceDelete({ current: container }, removeItems));

		act(() => row.dispatchEvent(backspace()));

		await waitFor(() => {
			expect(removeItems).toHaveBeenCalledWith([
				navigationTreeStore.getState().flatIndex.section,
				navigationTreeStore.getState().flatIndex.other,
			]);
			expect(navigationTreeStore.getState().multiSelectedIds.size).toBe(0);
		});
	});

	it("keeps Backspace available while typing in navigation controls", () => {
		const input = document.createElement("input");
		row.append(input);
		input.focus();
		const removeItems = jest.fn(async () => true);
		renderHook(() => useNavigationBackspaceDelete({ current: container }, removeItems));

		act(() => input.dispatchEvent(backspace()));

		expect(removeItems).not.toHaveBeenCalled();
		input.remove();
	});

	it("starts only one deletion while the request is in flight", () => {
		let finish: (removed: boolean) => void;
		const removeItems = jest.fn(
			() =>
				new Promise<boolean>((resolve) => {
					finish = resolve;
				}),
		);
		renderHook(() => useNavigationBackspaceDelete({ current: container }, removeItems));

		act(() => {
			row.dispatchEvent(backspace());
			row.dispatchEvent(backspace());
		});

		expect(removeItems).toHaveBeenCalledTimes(1);
		finish(false);
	});

	it("ignores modified and repeated Backspace presses", () => {
		const removeItems = jest.fn(async () => true);
		renderHook(() => useNavigationBackspaceDelete({ current: container }, removeItems));

		act(() => {
			row.dispatchEvent(
				new KeyboardEvent("keydown", { key: "Backspace", altKey: true, bubbles: true, cancelable: true }),
			);
			row.dispatchEvent(
				new KeyboardEvent("keydown", { key: "Backspace", repeat: true, bubbles: true, cancelable: true }),
			);
		});

		expect(removeItems).not.toHaveBeenCalled();
	});
});
