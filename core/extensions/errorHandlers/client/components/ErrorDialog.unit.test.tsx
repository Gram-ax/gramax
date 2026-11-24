import { ErrorDialog } from "@ext/errorHandlers/client/components/ErrorDialog";
import { fireEvent, render, screen } from "@testing-library/react";
import { Dialog } from "@ui-kit/Dialog";

// `jest.setup.js` stubs only the dialog parts it needs; the error dialog's header is not one of them.
jest.mock("@ui-kit/Dialog", () => ({
	...jest.requireActual("@ui-kit/Dialog"),
	DialogHeader: "div",
}));

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

const renderDialog = (onClick: () => void) =>
	render(
		<Dialog open>
			<ErrorDialog
				details={false}
				kind="user-action"
				primaryButton={{
					text: "Recover",
					onClick,
					confirm: { title: "Recover the catalog?", confirmText: "Yes" },
				}}
				title="Broken"
			/>
		</Dialog>,
	);

describe("ErrorDialog action with a confirmation", () => {
	test("asks in a popover first and acts on its confirm button", async () => {
		const onClick = jest.fn();
		renderDialog(onClick);

		fireEvent.click(screen.getByRole("button", { name: "Recover" }));
		expect(onClick).not.toHaveBeenCalled();

		await screen.findByRole("alertdialog", { name: "Recover the catalog?" });
		fireEvent.click(screen.getByRole("button", { name: "Yes" }));

		expect(onClick).toHaveBeenCalledTimes(1);
	});

	test("does not act when the popover is cancelled", async () => {
		const onClick = jest.fn();
		renderDialog(onClick);

		fireEvent.click(screen.getByRole("button", { name: "Recover" }));
		await screen.findByRole("alertdialog", { name: "Recover the catalog?" });
		fireEvent.click(screen.getByRole("button", { name: "cancel" }));

		expect(onClick).not.toHaveBeenCalled();
	});
});
