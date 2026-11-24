import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { type ComponentProps, createElement } from "react";
import HomeLayoutEditBar from "./HomeLayoutEditBar";
import { HomeLayoutEditBarSlotContext } from "./HomeLayoutEditBarSlot";

jest.mock("@ext/localization/locale/translate", () => (key: string) => key);

const renderBar = (props: Partial<ComponentProps<typeof HomeLayoutEditBar>>, slot: HTMLElement | null) => {
	const onSave = jest.fn();
	const onCancel = jest.fn();
	const onAddSection = jest.fn();
	render(
		createElement(
			TooltipProvider,
			null,
			createElement(
				HomeLayoutEditBarSlotContext.Provider,
				{ value: { slot, setSlot: jest.fn() } },
				createElement(HomeLayoutEditBar, { editScope: "global", onAddSection, onCancel, onSave, ...props }),
			),
		),
	);
	return { onAddSection, onCancel, onSave };
};

const createSlot = () => document.body.appendChild(document.createElement("div"));
const exitTitle = "confirmation.discard-homepage-changes.title";
const saveAction = "confirmation.discard-homepage-changes.buttons.primary";
const discardAction = "confirmation.discard-homepage-changes.buttons.secondary";

describe("HomeLayoutEditBar", () => {
	test("locks every action while saving", () => {
		const { onAddSection, onCancel, onSave } = renderBar({ isSaving: true }, createSlot());

		for (const name of ["save", "exit", "add-section"]) {
			const button = screen.getByRole("button", { name });
			fireEvent.click(button);
			expect(button.hasAttribute("disabled")).toBe(true);
		}
		expect(onSave).not.toHaveBeenCalled();
		expect(onCancel).not.toHaveBeenCalled();
		expect(onAddSection).not.toHaveBeenCalled();
	});

	test("saves on a click when nothing is being saved", () => {
		const { onSave } = renderBar({ isSaving: false }, createSlot());

		fireEvent.click(screen.getByRole("button", { name: "save" }));

		expect(onSave).toHaveBeenCalledTimes(1);
	});

	test.each([saveAction, discardAction])(
		"exit confirmation routes %s to the corresponding action",
		async (action) => {
			const { onSave, onCancel } = renderBar(
				{
					hasUnsavedChanges: true,
				},
				createSlot(),
			);
			fireEvent.click(screen.getByRole("button", { name: "exit" }));
			await screen.findByRole("alertdialog", { name: exitTitle });
			expect(onSave).not.toHaveBeenCalled();
			expect(onCancel).not.toHaveBeenCalled();
			fireEvent.click(screen.getByRole("button", { name: action }));
			expect(onSave).toHaveBeenCalledTimes(action === saveAction ? 1 : 0);
			expect(onCancel).toHaveBeenCalledTimes(action === discardAction ? 1 : 0);
		},
	);

	test("exits immediately when there are no unsaved changes", () => {
		const { onSave, onCancel } = renderBar({}, createSlot());
		fireEvent.click(screen.getByRole("button", { name: "exit" }));
		expect(onCancel).toHaveBeenCalledTimes(1);
		expect(onSave).not.toHaveBeenCalled();
		expect(screen.queryByRole("alertdialog")).toBeNull();
	});

	test("uses the guarded save action when exiting", async () => {
		const onSaveOnExit = jest.fn();
		const { onSave, onCancel } = renderBar(
			{
				hasUnsavedChanges: true,
				onSaveOnExit,
			},
			createSlot(),
		);
		fireEvent.click(screen.getByRole("button", { name: "exit" }));
		await screen.findByRole("alertdialog", { name: exitTitle });
		fireEvent.click(screen.getByRole("button", { name: saveAction }));
		expect(onSaveOnExit).toHaveBeenCalledTimes(1);
		expect(onSave).not.toHaveBeenCalled();
		expect(onCancel).not.toHaveBeenCalled();
	});

	test("renders nothing without an edit scope or a header slot", () => {
		const slot = createSlot();
		renderBar({ editScope: null }, slot);
		renderBar({}, null);

		expect(slot.textContent).toBe("");
		expect(screen.queryByRole("button", { name: "save" })).toBeNull();
	});
});
