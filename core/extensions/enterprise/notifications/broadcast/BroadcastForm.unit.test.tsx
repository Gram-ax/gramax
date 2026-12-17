import { ItemType } from "@core/FileStructue/Item/ItemType";
import BroadcastFormContent from "@ext/enterprise/notifications/broadcast/components/BroadcastFormContent";
import type {
	BroadcastArticleOption,
	BroadcastGroup,
	BroadcastPreviewResult,
} from "@ext/enterprise/notifications/broadcast/types";
import { useCatalogBroadcast } from "@ext/enterprise/notifications/broadcast/useCatalogBroadcast";
import { PUBLISH_PANEL_ID } from "@ext/git/core/GitPublish/PublishPanel/constants";
import { useSettingsCloseGuard } from "@ext/settings/components/useSettingsCloseGuard";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Dialog } from "@ui-kit/Dialog";
import { useFloatingPanelStore } from "@ui-kit/FloatingPanel";
import { dismiss, Toaster } from "@ui-kit/Toast";

const mockClient = {
	availability: jest.fn(async () => ({ status: "allowed" as const, mainBranch: "release", commit: "commit" })),
	articles: jest.fn(
		async (): Promise<BroadcastArticleOption[]> => [
			{ refPath: "procedure.md", title: "Порядок оформления и регистрации " },
			{ refPath: "general.md", title: "Общее" },
		],
	),
	users: jest.fn(async () => [{ kind: "user", value: "alice@bank.ru", name: "Alice", hasAccess: true }]),
	groups: jest.fn(
		async (): Promise<BroadcastGroup[]> => [{ id: "admins", name: "Администраторы", kind: "ges", hasAccess: true }],
	),
	preview: jest.fn(
		async (): Promise<BroadcastPreviewResult> => ({
			recipients: 1,
			withoutAccess: {},
			unpublished: [],
			changed: [],
			articleWarnings: {},
		}),
	),
	send: jest.fn(async () => ({ id: 1, recipients: 1 })),
};

jest.mock("@ext/enterprise/notifications/broadcast/BroadcastClient", () => ({
	// biome-ignore lint/style/useNamingConvention: jest module-factory flag
	__esModule: true,
	default: jest.fn(() => mockClient),
}));

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const api = {};
	return {
		// biome-ignore lint/style/useNamingConvention: jest module-factory flag
		__esModule: true,
		useApiUrlCreator: () => api,
	};
});

jest.unmock("ics-ui-kit/components/dialog");

jest.mock("@ext/settings/logic/hooks", () => ({
	useSetting: () => ["ru", jest.fn()],
}));

const BroadcastSettings = ({
	catalogName,
	onClose,
	onLeaveSettings,
	settingsDirty = false,
}: {
	catalogName: string;
	onClose: () => void;
	onLeaveSettings?: () => void;
	settingsDirty?: boolean;
}) => {
	const guard = useSettingsCloseGuard({ isDirty: settingsDirty, onDiscard: () => {} });
	const broadcast = useCatalogBroadcast({
		catalogName,
		enabled: true,
		onDone: onClose,
		onCatalogChange: onClose,
		onBeforePublication: (publish) => {
			const review = () => {
				onLeaveSettings?.();
				publish();
			};
			if (settingsDirty) guard.queuePendingAction(review);
			else review();
		},
	});
	return (
		<>
			{!broadcast.reviewingPublication && (
				<Dialog open>
					<BroadcastFormContent
						catalogSelected={!!catalogName}
						form={broadcast.form}
						onCancel={broadcast.cancel}
						onReviewPublication={broadcast.reviewPublication}
					/>
				</Dialog>
			)}
			{guard.confirmationDialog}
		</>
	);
};

const clickWhenEnabled = async (control: HTMLElement) => {
	await waitFor(() => expect(control.closest("button")?.disabled).toBe(false));
	fireEvent.click(control);
};

const chooseArticle = async (title: string, current = "Select an article or section") => {
	await clickWhenEnabled(await screen.findByText(current, { exact: true }));
	fireEvent.click(await screen.findByRole("option", { name: (name) => name.startsWith(`${title} `) }));
};

describe("broadcast form", () => {
	test.each([
		[{ status: "missing-main-branch" }, "Choose the main branch"],
		[{ status: "wrong-branch", mainBranch: "release" }, "switch to the main branch «release»"],
		[{ status: "unavailable" }, "Cannot check"],
	])("blocks the form when the branch check returns %s", async (availability, reason) => {
		mockClient.availability.mockResolvedValueOnce(availability as never);
		render(<BroadcastSettings catalogName="cards" onClose={jest.fn()} />);
		await waitFor(() => expect(screen.getByRole("status").textContent).toContain(reason));
		expect((screen.getByTestId("broadcast-send") as HTMLButtonElement).disabled).toBe(true);
		expect(mockClient.articles).not.toHaveBeenCalled();
	});
	test("does not enable sending while the main branch is being checked", () => {
		mockClient.availability.mockReturnValueOnce(new Promise(() => {}));
		render(<BroadcastSettings catalogName="cards" onClose={jest.fn()} />);
		expect(screen.getByRole("status", { name: "Loading..." })).toBeTruthy();
		expect((screen.getByTestId("broadcast-send") as HTMLButtonElement).disabled).toBe(true);
	});
	beforeAll(() => {
		Element.prototype.scrollIntoView = jest.fn();
	});
	beforeEach(() => jest.clearAllMocks());

	test("only enables form fields once the selected catalog is ready", async () => {
		const onClose = jest.fn();
		const { rerender } = render(<BroadcastSettings catalogName="" onClose={onClose} />);
		const title = screen.getByTestId("broadcast-title");
		const body = screen.getByTestId("broadcast-text");
		const send = screen.getByTestId("broadcast-send");
		const article = screen.getByText("Select an article or section", { exact: true }).closest("button");
		const recipients = within(screen.getByRole("group", { name: "Recipients" })).getAllByRole("combobox");
		const fields = [article, title, body, ...recipients, send];

		for (const field of fields) expect(field).toHaveProperty("disabled", true);
		expect(mockClient.availability).not.toHaveBeenCalled();

		rerender(<BroadcastSettings catalogName="cards" onClose={onClose} />);

		expect(screen.getByRole("status", { name: "Loading..." })).toBeTruthy();
		for (const field of fields) expect(field).toHaveProperty("disabled", true);
		await waitFor(() => {
			for (const field of fields) expect(field).toHaveProperty("disabled", false);
		});
	});

	test("shows length errors only after input exceeds the limits and keeps sending disabled until both fields fit", async () => {
		render(<BroadcastSettings catalogName="cards" onClose={jest.fn()} />);
		const title = await screen.findByTestId("broadcast-title");
		const body = screen.getByTestId("broadcast-text");
		const send = screen.getByTestId("broadcast-send") as HTMLButtonElement;
		await waitFor(() => expect(send.disabled).toBe(false));
		expect(screen.queryByText(/(?:300|5000) characters/i)).toBeNull();

		fireEvent.change(title, { target: { value: "x".repeat(301) } });
		fireEvent.change(body, { target: { value: "y".repeat(5001) } });
		expect(screen.getByText("Shorten the title to 300 characters or fewer.")).toBeTruthy();
		expect(screen.getByText("Shorten the text to 5000 characters or fewer.")).toBeTruthy();
		expect(send.disabled).toBe(true);

		fireEvent.change(title, { target: { value: "x".repeat(300) } });
		expect(screen.queryByText(/Shorten the title/)).toBeNull();
		expect(send.disabled).toBe(true);
		fireEvent.change(body, { target: { value: "y".repeat(5000) } });
		expect(screen.queryByText(/Shorten the text/)).toBeNull();
		expect(send.disabled).toBe(false);
	});

	test("selects an article whose title has trailing whitespace", async () => {
		render(<BroadcastSettings catalogName="cards" onClose={jest.fn()} />);
		const trigger = await screen.findByText("Select an article or section", { exact: true });
		await clickWhenEnabled(trigger);
		fireEvent.click(await screen.findByRole("option", { name: "Порядок оформления и регистрации Article" }));
		expect(await screen.findByText("Порядок оформления и регистрации", { exact: true })).toBeTruthy();
	});

	test("distinguishes articles with the same title by their parent section", async () => {
		mockClient.articles.mockResolvedValueOnce([
			{ refPath: "cards/rates.md", title: "Тарифы", breadcrumb: ["Кредитные карты"] },
			{ refPath: "loans/rates.md", title: "Тарифы", breadcrumb: ["Кредиты"] },
		]);
		render(<BroadcastSettings catalogName="bank" onClose={jest.fn()} />);
		await clickWhenEnabled(await screen.findByText("Select an article or section", { exact: true }));
		expect(await screen.findByRole("option", { name: "Тарифы Article · Кредитные карты" })).toBeTruthy();
		fireEvent.click(await screen.findByRole("option", { name: "Тарифы Article · Кредиты" }));
		await waitFor(() =>
			expect(mockClient.preview).toHaveBeenCalledWith({
				catalogName: "bank",
				groups: [],
				articles: ["loans/rates.md"],
			}),
		);
	});

	test("sends to a selected user without requiring a group", async () => {
		render(<Toaster />);
		const { unmount } = render(<BroadcastSettings catalogName="bank" onClose={() => unmount()} />);
		await chooseArticle("Общее");
		const recipients = await screen.findByRole("group", { name: "Recipients" });
		expect(within(recipients).queryByRole("heading")).toBeNull();
		fireEvent.change(screen.getByTestId("broadcast-title"), { target: { value: "Notice" } });
		fireEvent.click(screen.getByTestId("broadcast-send"));
		expect(screen.getByText("Choose at least one addressee")).toBeTruthy();
		expect(mockClient.send).not.toHaveBeenCalled();
		const groupsPicker = within(within(recipients).getByRole("group", { name: "User groups" })).getByRole(
			"combobox",
		);
		const users = within(recipients).getByRole("group", { name: "Individual recipients" });
		expect(
			within(users).getByText("Choose users with access to the catalog whom you want to notify directly."),
		).toBeTruthy();
		const picker = within(users).getByRole("combobox");
		expect(document.activeElement).toBe(groupsPicker);
		expect(groupsPicker.getAttribute("aria-invalid")).toBe("true");
		expect(picker.getAttribute("aria-invalid")).toBe("true");
		fireEvent.click(picker);
		fireEvent.click(await screen.findByRole("option", { name: /Alice/ }));
		expect(screen.queryByText("Choose at least one addressee")).toBeNull();
		expect(groupsPicker.getAttribute("aria-invalid")).not.toBe("true");
		expect(picker.getAttribute("aria-invalid")).not.toBe("true");
		fireEvent.click(picker);
		fireEvent.click(screen.getByTestId("broadcast-send"));
		await waitFor(() =>
			expect(mockClient.send).toHaveBeenCalledWith(
				expect.objectContaining({
					users: ["alice@bank.ru"],
					groups: [],
					articles: ["general.md"],
				}),
			),
		);
		expect(await screen.findByText("Notification sent")).toBeTruthy();
		expect(screen.queryByRole("dialog")).toBeNull();
		dismiss();
	});

	test("submit shows the rejected person at the send button and keeps the draft", async () => {
		render(<BroadcastSettings catalogName="bank" onClose={jest.fn()} />);
		await chooseArticle("Общее");
		const picker = within(await screen.findByRole("group", { name: "Individual recipients" })).getByRole(
			"combobox",
		);
		fireEvent.click(picker);
		fireEvent.click(await screen.findByRole("option", { name: /Alice/ }));
		fireEvent.click(picker);
		const title = screen.getByTestId("broadcast-title");
		fireEvent.change(title, { target: { value: "Review" } });
		const current = await mockClient.preview();
		mockClient.preview.mockResolvedValueOnce({ ...current, recipients: 0, usersWithoutAccess: ["alice@bank.ru"] });
		fireEvent.click(screen.getByTestId("broadcast-send"));
		const issue = await screen.findByRole("alertdialog");
		expect(issue.textContent).toContain("Alice");
		expect(issue.textContent).toContain("Grant access or remove");
		expect(mockClient.send).not.toHaveBeenCalled();
		fireEvent.click(within(issue).getByRole("button", { name: "Go back" }));
		expect(title).toHaveProperty("value", "Review");
		expect(screen.queryByRole("alertdialog")).toBeNull();
	});

	test("shows a warning for selected group members without access", async () => {
		mockClient.preview.mockResolvedValueOnce({
			recipients: 1,
			withoutAccess: { admins: 2 },
			unpublished: [],
			changed: [],
			articleWarnings: {},
		});
		render(<BroadcastSettings catalogName="cards" onClose={jest.fn()} />);
		const trigger = within(await screen.findByRole("group", { name: "User groups" })).getByRole("combobox");
		expect(screen.queryByRole("button", { name: "Acknowledge by" })).toBeNull();
		await clickWhenEnabled(trigger);
		fireEvent.click(await screen.findByRole("option", { name: "Администраторы" }));
		fireEvent.click(trigger);
		await screen.findByRole("group", { name: /Администраторы.*No access to the catalog/ });
		await waitFor(() => expect(screen.getByRole("status")).toHaveProperty("textContent", "1 person will get it."));
	});

	test("warns when no one can receive the notification, even without per-group counts", async () => {
		mockClient.preview.mockResolvedValueOnce({
			recipients: 0,
			withoutAccess: {},
			unpublished: [],
			changed: [],
			articleWarnings: {},
		});
		render(<BroadcastSettings catalogName="cards" onClose={jest.fn()} />);
		const trigger = within(await screen.findByRole("group", { name: "User groups" })).getByRole("combobox");
		await clickWhenEnabled(trigger);
		fireEvent.click(await screen.findByRole("option", { name: "Администраторы" }));
		fireEvent.click(trigger);
		await waitFor(() =>
			expect(screen.getByRole("status")).toHaveProperty(
				"textContent",
				expect.stringContaining("0 people will get it."),
			),
		);
	});

	test("keeps the warning on an empty group when another group adds a recipient", async () => {
		mockClient.groups.mockResolvedValueOnce([
			{ id: "empty", name: "Сопровождение", kind: "ges", hasAccess: true },
			{ id: "admins", name: "Администраторы", kind: "ges", hasAccess: true },
		]);
		const emptyGroup = {
			recipients: 0,
			groupsWithoutRecipients: ["empty"],
			withoutAccess: {},
			unpublished: [],
			changed: [],
			articleWarnings: {},
		};
		mockClient.preview.mockResolvedValueOnce(emptyGroup).mockResolvedValueOnce({ ...emptyGroup, recipients: 1 });
		render(<BroadcastSettings catalogName="cards" onClose={jest.fn()} />);
		const trigger = within(await screen.findByRole("group", { name: "User groups" })).getByRole("combobox");
		await clickWhenEnabled(trigger);
		fireEvent.click(await screen.findByRole("option", { name: "Сопровождение" }));
		fireEvent.click(trigger);
		const warning = /Сопровождение.*There are no recipients in this group/;
		await screen.findByRole("group", { name: warning });
		fireEvent.click(trigger);
		fireEvent.click(await screen.findByRole("option", { name: "Администраторы" }));
		fireEvent.click(trigger);
		await waitFor(() => expect(screen.getByRole("status").textContent).toContain("1 person will get it."));
		expect(screen.getByRole("group", { name: warning })).toBeTruthy();
		expect(screen.getByRole("group", { name: "Администраторы" })).toBeTruthy();
	});

	test("shows groups without access as disabled and excludes them from the preview", async () => {
		mockClient.groups.mockResolvedValueOnce([
			{ id: "outside", name: "Outside", kind: "ges", hasAccess: false },
			{ id: "mixed", name: "Mixed", kind: "ges", hasAccess: false },
			{ id: "all", name: "All readers", kind: "ges", hasAccess: true },
		]);
		render(<BroadcastSettings catalogName="cards" onClose={jest.fn()} />);
		const trigger = within(await screen.findByRole("group", { name: "User groups" })).getByRole("combobox");
		await clickWhenEnabled(trigger);
		const outside = await screen.findByRole("option", { name: /Outside.*access/i });
		expect(outside.getAttribute("aria-disabled")).toBe("true");
		fireEvent.click(outside);
		const mixed = await screen.findByRole("option", { name: /Mixed.*access/i });
		expect(mixed.getAttribute("aria-disabled")).toBe("true");
		fireEvent.click(mixed);
		fireEvent.click(await screen.findByRole("option", { name: "All readers" }));
		await waitFor(() =>
			expect(mockClient.preview).toHaveBeenCalledWith(expect.objectContaining({ groups: ["all"] })),
		);
	});

	test.each(["changed", "unpublished", "mixed"] as const)(
		"warns about %s articles and restores the draft after reviewing publication",
		async (kind) => {
			const leave = jest.fn();
			const panels = useFloatingPanelStore.getState();
			panels.registerPanel({ id: PUBLISH_PANEL_ID, title: "Publish" });
			render(
				<BroadcastSettings
					catalogName="cards"
					onClose={jest.fn()}
					onLeaveSettings={leave}
					settingsDirty={kind === "mixed"}
				/>,
			);
			await chooseArticle("Порядок оформления и регистрации");
			const picker = within(await screen.findByRole("group", { name: "Individual recipients" })).getByRole(
				"combobox",
			);
			fireEvent.click(picker);
			fireEvent.click(await screen.findByRole("option", { name: /Alice/ }));
			fireEvent.click(picker);
			const title = screen.getByTestId("broadcast-title");
			fireEvent.change(title, { target: { value: "Notice" } });
			const preview = {
				recipients: 1,
				withoutAccess: {},
				changed: kind === "unpublished" ? [] : Array.from({ length: 120 }, (_, i) => `Article ${i}`),
				unpublished: kind === "changed" ? [] : ["New article"],
				articleWarnings: {},
			};
			mockClient.preview.mockResolvedValue(preview);
			try {
				fireEvent.click(screen.getByTestId("broadcast-send"));
				expect(title.closest("[inert]")).not.toBeNull();
				expect(title).toHaveProperty("disabled", false);
				expect(screen.getByTestId("broadcast-text")).toHaveProperty("disabled", false);
				const warning = await screen.findByRole("alertdialog");
				expect(title.closest("[inert]")).toBeNull();
				expect(mockClient.send).not.toHaveBeenCalled();
				expect(within(warning).queryByRole("list")).toBeNull();
				if (kind === "changed") expect(warning.textContent).toContain("only after you publish");
				if (kind !== "changed") {
					expect(warning.textContent).toContain("The selected material has never been published");
					expect(within(warning).queryByRole("button", { name: "Send" })).toBeNull();
				}
				fireEvent.click(within(warning).getByRole("button", { name: "Publish…" }));
				if (kind === "mixed") {
					expect(leave).not.toHaveBeenCalled();
					fireEvent.click(await screen.findByRole("button", { name: "Leave" }));
				}
				expect(leave).toHaveBeenCalledTimes(1);
				expect(useFloatingPanelStore.getState().panels[PUBLISH_PANEL_ID].isOpen).toBe(true);
				expect(screen.queryByTestId("broadcast-title")).toBeNull();
				act(() => panels.setIsOpen(PUBLISH_PANEL_ID, false));
				expect(await screen.findByTestId("broadcast-title")).toHaveProperty("value", "Notice");
				expect(screen.getByText("Alice")).toBeTruthy();
				expect(mockClient.send).not.toHaveBeenCalled();
				await clickWhenEnabled(screen.getByTestId("broadcast-send"));
				const nextWarning = await screen.findByRole("alertdialog");
				if (kind === "changed") {
					fireEvent.click(within(nextWarning).getByRole("button", { name: "Send" }));
					await waitFor(() => expect(mockClient.send).toHaveBeenCalledTimes(1));
				} else {
					fireEvent.click(within(nextWarning).getByRole("button", { name: "Go back" }));
					expect(screen.queryByRole("alertdialog")).toBeNull();
				}
			} finally {
				panels.unregisterPanel(PUBLISH_PANEL_ID);
				mockClient.preview.mockResolvedValue({ ...preview, changed: [], unpublished: [] });
			}
		},
	);
	test("choosing a section replaces the article and sends only the section itself", async () => {
		mockClient.articles.mockResolvedValueOnce([
			{ refPath: "start.md", title: "Start" },
			{ refPath: "guide/_index.md", title: "Guide", type: ItemType.category },
			{ refPath: "guide/child.md", title: "Child", breadcrumb: ["Guide"] },
		]);
		render(<BroadcastSettings catalogName="cards" onClose={jest.fn()} />);
		await chooseArticle("Start");
		await chooseArticle("Guide", "Start");
		const picker = await screen.findByText("Guide", { exact: true });
		await waitFor(() =>
			expect(mockClient.preview).toHaveBeenCalledWith(
				expect.objectContaining({
					articles: ["guide/_index.md"],
				}),
			),
		);
		expect(picker.textContent).toContain("Guide");
		expect(picker.textContent).not.toContain("_index.md");
		fireEvent.click(picker);
		expect(await screen.findByRole("option", { name: "Guide Section" })).toBeTruthy();
		expect(screen.getByRole("option", { name: "Child Article · Guide" })).toBeTruthy();
	});
});
