import CheckoutConflictErrorComponent from "@ext/git/actions/Branch/error/components/CheckoutConflictError";
import { fireEvent, render, screen } from "@testing-library/react";
import { Dialog } from "@ui-kit/Dialog";
import { createElement } from "react";

// The `jest.setup.js` stub without the `DialogHeader` that `ErrorDialog` renders. Stubbing `@ui-kit/Dialog`
// instead would hand `ErrorDialog` a half-loaded copy: that module imports `ErrorDialog` back.
jest.mock("ics-ui-kit/components/dialog", () => ({
	Dialog: "div",
	DialogBody: "div",
	DialogContent: "div",
	DialogDescription: "div",
	DialogHeader: "div",
	DialogTitle: "div",
}));

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

describe("CheckoutConflictErrorComponent", () => {
	it("shows separate diagnosis and recipe, and closes on its only button", () => {
		const onCancelClick = jest.fn();
		render(
			createElement(
				Dialog,
				{ open: true },
				createElement(CheckoutConflictErrorComponent, { error: {} as never, onCancelClick }),
			),
		);

		expect(screen.getByText("git.checkout.error.conflict")).toBeTruthy();
		expect(screen.getByText("git.checkout.error.conflict-diagnosis")).toBeTruthy();
		expect(screen.getByText("git.checkout.error.conflict-recipe")).toBeTruthy();

		fireEvent.click(screen.getByRole("button", { name: "close" }));
		expect(onCancelClick).toHaveBeenCalledTimes(1);
	});
});
