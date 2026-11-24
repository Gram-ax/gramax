import { RepositoryHealthcheckDialog } from "@ext/git/actions/RepositoryBroken/RepositoryHealthcheckFailed";
import { fireEvent, render, screen } from "@testing-library/react";
import { Dialog } from "@ui-kit/Dialog";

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

const renderDialog = (onRecover: () => void) => {
	render(
		<Dialog open>
			<RepositoryHealthcheckDialog
				body="Broken history"
				cause={new Error("failed to lock file")}
				escapeHatch={{ text: "Download ZIP", onClick: () => {} }}
				onIgnore={() => {}}
				onRecover={onRecover}
				title="Broken"
			/>
		</Dialog>,
	);
	return screen.getByRole("button", { name: "git.error.broken.healthcheck.recover.button" });
};

describe("RepositoryHealthcheckDialog", () => {
	test("warns about local branches in the dialog itself", () => {
		renderDialog(() => {});

		expect(screen.getByText("git.error.broken.healthcheck.recover.warning")).toBeTruthy();
	});

	test("recovers on the first click, without a second confirmation", () => {
		const onRecover = jest.fn();
		fireEvent.click(renderDialog(onRecover));

		expect(onRecover).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole("alertdialog")).toBeNull();
	});

	test("does not focus recovery: Enter on the dialog that opened by itself must not wipe local branches", () => {
		const recover = renderDialog(() => {});

		expect(document.activeElement).not.toBe(recover);
	});
});
