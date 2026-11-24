import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import { act, fireEvent, render, screen } from "@testing-library/react";
import HomeLayoutExitPopover from "./HomeLayoutExitPopover";

jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { notify: jest.fn() },
}));

jest.mock("@ext/localization/locale/translate", () => (key: string) => {
	const translations: Record<string, string> = {
		"confirmation.discard-homepage-changes.title": "Save changes?",
		"confirmation.discard-homepage-changes.body": "Are you sure you want to exit edit mode?",
		"confirmation.discard-homepage-changes.buttons.primary": "Save",
		"confirmation.discard-homepage-changes.buttons.secondary": "Don't save",
	};
	return translations[key] ?? key;
});

const renderExit = (hasUnsavedChanges = true, onSave = jest.fn<unknown, []>()) => {
	const onDiscard = jest.fn();
	render(
		<HomeLayoutExitPopover hasUnsavedChanges={hasUnsavedChanges} onDiscard={onDiscard} onSave={onSave}>
			<button type="button">Exit</button>
		</HomeLayoutExitPopover>,
	);
	return { onDiscard, onSave };
};

test("exits directly without changes", () => {
	const { onDiscard, onSave } = renderExit(false);
	fireEvent.click(screen.getByRole("button", { name: "Exit" }));
	expect(onDiscard).toHaveBeenCalledTimes(1);
	expect(onSave).not.toHaveBeenCalled();
	expect(screen.queryByRole("alertdialog")).toBeNull();
});

test("focuses Save and shows a warning only on Don't save", async () => {
	renderExit();
	fireEvent.click(screen.getByRole("button", { name: "Exit" }));
	const popover = await screen.findByRole("alertdialog", { name: "Save changes?" });
	const save = screen.getByRole("button", { name: "Save" });
	expect(document.activeElement).toBe(save);
	expect(save.classList.contains("bg-primary-accent")).toBe(true);
	expect(screen.getByRole("button", { name: "Don't save" }).className).toContain("text-status-warning-fg");
	expect(popover.querySelector("svg")).toBeNull();
});

test("Escape dismisses the confirmation without losing changes", async () => {
	const { onDiscard, onSave } = renderExit();
	fireEvent.click(screen.getByRole("button", { name: "Exit" }));
	const popover = await screen.findByRole("alertdialog", { name: "Save changes?" });
	fireEvent.keyDown(screen.getByRole("button", { name: "Save" }), { key: "Escape" });
	expect(popover.isConnected).toBe(false);
	expect(onDiscard).not.toHaveBeenCalled();
	expect(onSave).not.toHaveBeenCalled();
});

test("Don't save discards the changes without saving", async () => {
	const { onDiscard, onSave } = renderExit();
	fireEvent.click(screen.getByRole("button", { name: "Exit" }));
	const popover = await screen.findByRole("alertdialog", { name: "Save changes?" });
	fireEvent.click(screen.getByRole("button", { name: "Don't save" }));
	expect(onDiscard).toHaveBeenCalledTimes(1);
	expect(onSave).not.toHaveBeenCalled();
	expect(popover.isConnected).toBe(false);
});

test("keeps both actions locked until saving finishes", async () => {
	let finish: () => void;
	const pending = new Promise<void>((resolve) => {
		finish = resolve;
	});
	const { onDiscard, onSave } = renderExit(
		true,
		jest.fn(() => pending),
	);
	fireEvent.click(screen.getByRole("button", { name: "Exit" }));
	const popover = await screen.findByRole("alertdialog", { name: "Save changes?" });
	const save = screen.getByRole("button", { name: "Save" });
	const discard = screen.getByRole("button", { name: "Don't save" });
	fireEvent.click(save);
	fireEvent.click(save);
	fireEvent.click(discard);
	fireEvent.keyDown(save, { key: "Escape" });
	expect(save).toHaveProperty("disabled", true);
	expect(discard).toHaveProperty("disabled", true);
	expect(popover.isConnected).toBe(true);
	expect(onSave).toHaveBeenCalledTimes(1);
	expect(onDiscard).not.toHaveBeenCalled();
	await act(async () => finish());
	expect(popover.isConnected).toBe(false);
});

test("reports a rejected save without discarding and allows a retry", async () => {
	const error = new Error("Network unavailable");
	const save = jest.fn().mockRejectedValueOnce(error).mockResolvedValueOnce(undefined);
	const { onDiscard } = renderExit(true, save);
	fireEvent.click(screen.getByRole("button", { name: "Exit" }));
	await screen.findByRole("alertdialog", { name: "Save changes?" });
	await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save" })));
	expect(ErrorConfirmService.notify).toHaveBeenCalledWith(expect.objectContaining({ cause: error }));
	expect(onDiscard).not.toHaveBeenCalled();
	expect(screen.queryByRole("alertdialog")).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: "Exit" }));
	await screen.findByRole("alertdialog", { name: "Save changes?" });
	await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save" })));
	expect(save).toHaveBeenCalledTimes(2);
	expect(onDiscard).not.toHaveBeenCalled();
});
