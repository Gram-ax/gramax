import { act, fireEvent, render, screen } from "@testing-library/react";
import { HintPopover } from "./HintPopover";
import { HintId, useHintsStore } from "./HintsStore";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

const anchorClick = jest.fn();

const renderHint = (when = true) =>
	render(
		<HintPopover
			description="Synchronize the catalog"
			id={HintId.SyncIncomingChanges}
			title="New changes"
			when={when}
		>
			{(open) => (
				<button data-open={open} onClick={anchorClick} type="button">
					sync
				</button>
			)}
		</HintPopover>,
	);

const hint = () => screen.queryByRole("dialog", { name: "New changes" });

// Radix attaches its outside-pointer listener a tick after the content mounts.
const outsideListenersReady = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

describe("HintPopover", () => {
	beforeEach(() => {
		localStorage.clear();
		anchorClick.mockClear();
		useHintsStore.setState({ dismissed: [], closed: [], requested: [] });
	});

	test("stays hidden while its condition is off", () => {
		renderHint(false);

		expect(hint()).toBeNull();
		expect(screen.getByRole("button", { name: "sync" }).dataset.open).toBe("false");
	});

	test("opens next to the anchor without taking the focus", () => {
		const outside = document.createElement("input");
		document.body.append(outside);
		outside.focus();

		renderHint();

		expect(hint()).not.toBeNull();
		expect(screen.getByRole("button", { name: "sync" }).dataset.open).toBe("true");
		expect(document.activeElement).toBe(outside);
		outside.remove();
	});

	test("closes on «Okay» for this session only", () => {
		renderHint();

		fireEvent.click(screen.getByRole("button", { name: "ok" }));

		expect(hint()).toBeNull();
		expect(useHintsStore.getState()).toMatchObject({ closed: [HintId.SyncIncomingChanges], dismissed: [] });
	});

	test("closes for good when «do not show again» is ticked", () => {
		renderHint();

		fireEvent.click(screen.getByRole("checkbox", { name: "do-not-show-again" }));
		fireEvent.click(screen.getByRole("button", { name: "ok" }));

		expect(hint()).toBeNull();
		expect(useHintsStore.getState().dismissed).toEqual([HintId.SyncIncomingChanges]);
	});

	test("closes on a click on the anchor and lets the click through", async () => {
		renderHint();
		await outsideListenersReady();

		const anchor = screen.getByRole("button", { name: "sync" });
		fireEvent.pointerDown(anchor);
		fireEvent.click(anchor);

		expect(hint()).toBeNull();
		expect(anchorClick).toHaveBeenCalledTimes(1);
	});

	test("stays open on a click elsewhere", async () => {
		renderHint();
		await outsideListenersReady();

		fireEvent.pointerDown(document.body);

		expect(hint()).not.toBeNull();
	});

	test("ignores Escape pressed outside it and closes on Escape pressed inside", () => {
		renderHint();

		fireEvent.keyDown(document.body, { key: "Escape" });
		expect(hint()).not.toBeNull();

		screen.getByRole("button", { name: "ok" }).focus();
		fireEvent.keyDown(document.activeElement, { key: "Escape" });
		expect(hint()).toBeNull();
	});
});
