import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import type FetchResponse from "@core-ui/ApiServices/Types/FetchResponse";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import t from "@ext/localization/locale/translate";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { createElement, Fragment } from "react";
import { useBranchCheckoutSettingsStore } from "./BranchCheckoutSettingsStore";
import { useBranchCheckout } from "./useBranchCheckout";

const Harness = () => {
	const { checkoutBranch, checkoutDialog } = useBranchCheckout();
	return createElement(
		Fragment,
		null,
		createElement("button", { type: "button", onClick: () => void checkoutBranch("feature") }, "checkout"),
		createElement(
			"button",
			{
				type: "button",
				onClick: () =>
					void checkoutBranch("release/docs", undefined, {
						catalogName: "cards",
						articlePath: "cards/B.md",
						currentBranch: "card-feature",
					}),
			},
			"open notified article",
		),
		createElement(
			"button",
			{
				type: "button",
				onClick: () => void checkoutBranch("feature", { mode: "transfer", hideConfirmation: true }),
			},
			"checkout with choice",
		),
		checkoutDialog,
	);
};

const mount = () =>
	render(
		createElement(TooltipProvider, {
			delayDuration: 0,
			// biome-ignore lint/correctness/noChildrenProp: Provider requires children in its props type
			children: createElement(ApiUrlCreatorStoreProvider, {
				value: new ApiUrlCreator("/", "catalog", "article.md"),
				// biome-ignore lint/correctness/noChildrenProp: Provider requires children in its props type
				children: createElement(Harness),
			}),
		}),
	);

describe("checkout preference in the UI", () => {
	let fetch: jest.SpyInstance;
	beforeEach(() => {
		localStorage.clear();
		useBranchCheckoutSettingsStore.setState({ mode: "transfer", hideConfirmation: false });
		fetch = jest.spyOn(FetchService, "fetch").mockImplementation(
			async (url) =>
				({
					ok: true,
					json: async () =>
						url.pathname.endsWith("statuses") ? [{ path: "article.md", status: "modified" }] : null,
				}) as FetchResponse,
		);
	});
	afterEach(() => jest.restoreAllMocks());

	test("opening another catalog checks its working tree and switches its own branch", async () => {
		mount();
		fireEvent.click(screen.getByText("open notified article"));
		await screen.findByRole("checkbox");
		expect(fetch.mock.calls[0][0].query.catalogName).toBe("cards");
		fireEvent.click(screen.getByRole("button", { name: t("git.checkout.transfer") }));
		await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		expect(fetch.mock.calls[1][0].query).toMatchObject({
			catalogName: "cards",
			articlePath: "cards/B.md",
			branch: "release%2Fdocs",
		});
	});

	test("asks before the first checkout and defaults to transferring changes", async () => {
		mount();
		fireEvent.click(screen.getByText("checkout"));
		await screen.findByRole("checkbox");
		expect(screen.queryByRole("switch")).toBeNull();
		expect(fetch).toHaveBeenCalledTimes(1);
		fireEvent.click(screen.getByRole("button", { name: t("git.checkout.transfer") }));
		await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		expect(fetch.mock.calls[0][0].query.commitOid).toBeUndefined();
		expect(fetch.mock.calls[1][0].query.transferChanges).toBe("true");
		expect(useBranchCheckoutSettingsStore.getState()).toMatchObject({
			mode: "transfer",
			hideConfirmation: false,
		});
	});

	test("cancel does not save a preference or switch branches", async () => {
		mount();
		fireEvent.click(screen.getByText("checkout"));
		await screen.findByRole("checkbox");
		fireEvent.click(screen.getByRole("button", { name: t("cancel") }));
		await waitFor(() => expect(screen.queryByRole("checkbox")).toBeNull());
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(useBranchCheckoutSettingsStore.getState()).toMatchObject({
			mode: "transfer",
			hideConfirmation: false,
		});
	});

	test("asks again when the user did not hide the dialog", async () => {
		mount();
		fireEvent.click(screen.getByText("checkout"));
		await screen.findByRole("checkbox");
		fireEvent.click(screen.getByRole("button", { name: t("git.checkout.transfer") }));
		await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		fireEvent.click(screen.getByText("checkout"));
		expect(await screen.findByRole("checkbox")).not.toBeNull();
		expect(fetch).toHaveBeenCalledTimes(3);
	});

	test("does not ask again after the user hides the dialog", async () => {
		mount();
		fireEvent.click(screen.getByText("checkout"));
		await screen.findByRole("checkbox");
		fireEvent.click(screen.getByRole("checkbox"));
		const updates = jest.fn();
		const unsubscribe = useBranchCheckoutSettingsStore.subscribe(updates);
		fireEvent.click(screen.getByRole("button", { name: t("git.checkout.transfer") }));
		await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		unsubscribe();
		expect(updates).toHaveBeenCalledTimes(1);
		expect(useBranchCheckoutSettingsStore.getState()).toMatchObject({ mode: "transfer", hideConfirmation: true });
		fireEvent.click(screen.getByText("checkout"));
		await waitFor(() => expect(fetch).toHaveBeenCalledTimes(4));
		expect(screen.queryByRole("switch")).toBeNull();
	});

	test("uses a choice embedded in another confirmation dialog without opening a second dialog", async () => {
		const updates = jest.fn();
		const unsubscribe = useBranchCheckoutSettingsStore.subscribe(updates);
		mount();
		fireEvent.click(screen.getByText("checkout with choice"));
		await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		unsubscribe();
		expect(screen.queryByRole("switch")).toBeNull();
		expect(fetch.mock.calls[1][0].query.transferChanges).toBe("true");
		expect(updates).toHaveBeenCalledTimes(1);
		expect(useBranchCheckoutSettingsStore.getState()).toMatchObject({ mode: "transfer", hideConfirmation: true });
	});

	test("shows only a close button when a dirty checkout is blocked by settings", async () => {
		useBranchCheckoutSettingsStore.setState({ mode: "block", hideConfirmation: false });
		mount();
		fireEvent.click(screen.getByText("checkout"));
		await screen.findByText(t("git.checkout.blocked-title"));
		expect(screen.queryByRole("checkbox")).toBeNull();
		expect(screen.queryByRole("button", { name: t("git.checkout.transfer") })).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: t("close") }));
		await waitFor(() => expect(screen.queryByText(t("git.checkout.blocked-title"))).toBeNull());
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	test("checks out a clean tree right away without asking", async () => {
		fetch.mockImplementation(
			async (url) =>
				({
					ok: true,
					json: async () => (url.pathname.endsWith("statuses") ? [] : null),
				}) as FetchResponse,
		);
		mount();
		fireEvent.click(screen.getByText("checkout"));
		await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		expect(screen.queryByRole("checkbox")).toBeNull();
		expect(fetch.mock.calls[1][0].query.transferChanges).toBe("true");
	});

	test("allows a clean checkout when transferring is disabled", async () => {
		fetch.mockImplementation(
			async (url) =>
				({
					ok: true,
					json: async () => (url.pathname.endsWith("statuses") ? [] : null),
				}) as FetchResponse,
		);
		useBranchCheckoutSettingsStore.setState({ mode: "block", hideConfirmation: false });
		mount();
		fireEvent.click(screen.getByText("checkout"));
		await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
		expect(screen.queryByRole("checkbox")).toBeNull();
		expect(fetch.mock.calls[1][0].query.transferChanges).toBe("false");
	});

	test("does not switch when checking local changes fails", async () => {
		fetch.mockResolvedValue({ ok: false });
		mount();
		fireEvent.click(screen.getByText("checkout"));
		await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
		expect(screen.queryByRole("switch")).toBeNull();
	});

	test("closing the panel while choosing cancels the checkout", async () => {
		const { unmount } = mount();
		fireEvent.click(screen.getByText("checkout"));
		await screen.findByRole("checkbox");
		unmount();
		await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
		expect(useBranchCheckoutSettingsStore.getState().hideConfirmation).toBe(false);
	});
});
