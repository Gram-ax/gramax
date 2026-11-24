import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import type { UseApiProps } from "@core-ui/hooks/useApi";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useBranchCheckoutSettingsStore } from "@ext/git/actions/Branch/BranchPanel/logic/BranchCheckoutSettingsStore";
import t from "@ext/localization/locale/translate";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { createElement } from "react";
import CheckoutHandler from "./CheckoutHandler";

const mockUseApiProps: UseApiProps[] = [];

jest.mock("@core-ui/hooks/useApi", () => ({
	...jest.requireActual("@core-ui/hooks/useApi"),
	useApi: (props: UseApiProps) => {
		mockUseApiProps.push(props);
		return { data: [{ path: "article.md", status: "modified" }] };
	},
}));

const mount = () =>
	render(
		createElement(TooltipProvider, {
			delayDuration: 0,
			// biome-ignore lint/correctness/noChildrenProp: Provider requires children in its props type
			children: createElement(ApiUrlCreatorStoreProvider, {
				value: new ApiUrlCreator("/", "catalog", "article.md"),
				// biome-ignore lint/correctness/noChildrenProp: Provider requires children in its props type
				children: createElement(CheckoutHandler, {
					currentBranchName: "main",
					branchToCheckout: "feature",
				}),
			}),
		}),
	);

describe("checkout from a branch link", () => {
	beforeEach(() => {
		localStorage.clear();
		useBranchCheckoutSettingsStore.setState({ mode: "block", hideConfirmation: false });
	});

	test("loads local changes once on mount without an error dialog", async () => {
		mount();

		await waitFor(() =>
			expect(mockUseApiProps).toContainEqual(
				expect.objectContaining({ auto: true, opts: { consumeError: true } }),
			),
		);
	});

	test("disables checkout with local changes when transferring is disabled in settings", async () => {
		mount();

		await waitFor(() =>
			expect((screen.getByRole("button", { name: t("change-and-sync") }) as HTMLButtonElement).disabled).toBe(
				true,
			),
		);
		const checkoutButton = screen.getByRole("button", { name: t("change-and-sync") });
		fireEvent.pointerMove(checkoutButton.parentElement!);
		expect((await screen.findByRole("tooltip")).textContent).toBe(t("git.checkout.enable-transfer-tooltip"));
		expect(screen.queryByRole("switch")).toBeNull();
	});
});
