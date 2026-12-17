import {
	RepositoryHealthcheckDialog,
	visibleCause,
} from "@ext/git/actions/RepositoryBroken/RepositoryHealthcheckFailed";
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

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: undefined },
}));

const renderDialog = (
	onRecover: () => void,
	{ cause }: { cause?: Error } = { cause: new Error("failed to lock file") },
) => {
	render(
		<Dialog open>
			<RepositoryHealthcheckDialog
				body="Broken history"
				cause={cause}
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

	test("shows no technical details for a cause the installation hides", () => {
		const hidden = Object.assign(new Error("Repository is broken"), {
			cause: Object.assign(new Error("failed to lock file"), { stack: undefined }),
			props: { causeHidden: true },
		});
		renderDialog(() => {}, { cause: visibleCause(hidden) });

		expect(screen.queryByText("technical-details")).toBeNull();
	});

	test("shows the message of a visible cause that has no stack", () => {
		const shown = Object.assign(new Error("Repository is broken"), {
			cause: Object.assign(new Error("failed to lock file"), { stack: undefined }),
		});
		renderDialog(() => {}, { cause: visibleCause(shown) });

		fireEvent.click(screen.getByText("technical-details"));
		expect(screen.getByText(/Message: failed to lock file/)).toBeTruthy();
	});
});
