import { act, fireEvent, render, screen } from "@testing-library/react";
import { ConfirmPopover } from "./ConfirmPopover";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

const deferred = () => {
	let resolve: () => void = () => {};
	const promise = new Promise<void>((r) => {
		resolve = r;
	});
	return { promise, resolve };
};

const renderPopover = (onConfirm: () => Promise<unknown>) =>
	render(
		<ConfirmPopover confirmText="Discard" onConfirm={onConfirm} title="Discard changes?">
			<button type="button">trigger</button>
		</ConfirmPopover>,
	);

describe("ConfirmPopover", () => {
	test("keeps its buttons disabled until the action settles", async () => {
		const action = deferred();
		renderPopover(() => action.promise);

		fireEvent.click(screen.getByRole("button", { name: "trigger" }));
		const popover = await screen.findByRole("alertdialog", { name: "Discard changes?" });
		fireEvent.click(screen.getByRole("button", { name: "Discard" }));

		expect(screen.getByRole("button", { name: "Discard" })).toHaveProperty("disabled", true);
		expect(screen.getByRole("button", { name: "cancel" })).toHaveProperty("disabled", true);

		await act(async () => action.resolve());
		expect(popover.isConnected).toBe(false);
	});

	test("runs a shift-click action once while it is still in progress", async () => {
		const action = deferred();
		const onConfirm = jest.fn(() => action.promise);
		renderPopover(onConfirm);

		const trigger = screen.getByRole("button", { name: "trigger" });
		fireEvent.click(trigger, { shiftKey: true });
		fireEvent.click(trigger, { shiftKey: true });

		expect(onConfirm).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole("alertdialog")).toBeNull();
		await act(async () => action.resolve());
	});
});
