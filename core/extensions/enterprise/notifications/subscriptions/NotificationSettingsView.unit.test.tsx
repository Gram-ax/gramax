import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Dialog } from "@ui-kit/Dialog";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { NotificationSettingsView } from "./NotificationSettingsView";
import { openNotificationSettings, openPersonalNotificationSettings } from "./openNotificationSettings";
import type { SubscriptionSettings } from "./types";

jest.mock("./openNotificationSettings", () => ({
	openNotificationSettings: jest.fn(),
	openPersonalNotificationSettings: jest.fn(),
}));

jest.unmock("ics-ui-kit/components/dialog");

const settings: SubscriptionSettings = {
	target: { resourceId: "bank/cards", path: "cards/_index.md", nodeKind: "section", title: "Credit cards" },
	hasChildren: true,
	mainBranch: "master",
	currentBranch: "master",
	enabled: true,
	includeComments: false,
	via: [],
	subscribers: [{ kind: "group", value: "support", name: "Support" }],
	canManage: true,
	legacyImported: true,
};
const props = (overrides: Partial<SubscriptionSettings> = {}) => ({
	settings: { ...settings, ...overrides },
	selection: { enabled: true, includeComments: false, subscribers: settings.subscribers },
	setSelection: jest.fn(),
	loading: false,
	loadFailed: false,
	databaseNotConfigured: false,
	saving: false,
	preview: async () => undefined,
	save: jest.fn(async () => true),
	search: jest.fn(async () => []),
	retry: jest.fn(),
	notifyError: jest.fn(),
	canManageSubscribers: true,
	itemRefPath: "cards/_index.md",
	onClose: jest.fn(),
});

const renderSubscribers = (value = props()) =>
	render(
		<Dialog open>
			<TooltipProvider>
				<NotificationSettingsView
					{...value}
					embeddedSaveButton={<button type="button">Save</button>}
					section="notificationSubscribers"
				/>
			</TooltipProvider>
		</Dialog>,
	);

describe("notification settings", () => {
	beforeEach(() => jest.clearAllMocks());
	test("the personal switch does not edit the assigned subscribers", () => {
		const value = props();
		render(<NotificationSettingsView {...value} />);
		fireEvent.click(screen.getByRole("switch", { name: "Receive notifications" }));
		expect(value.setSelection).toHaveBeenCalledWith(
			expect.objectContaining({ enabled: false, subscribers: settings.subscribers }),
		);
	});
	test("the personal tab shows only personal preferences even for an owner", () => {
		render(<NotificationSettingsView {...props()} />);
		expect(screen.getByRole("switch", { name: "Receive notifications" })).toBeTruthy();
		expect(screen.queryByLabelText("Include child articles")).toBeNull();
		expect(screen.getByLabelText("Comments and replies")).toBeTruthy();
		expect(screen.queryByRole("group", { name: "Groups" })).toBeNull();
		expect(screen.queryByRole("group", { name: "Users" })).toBeNull();
		expect(screen.queryByRole("button", { name: "Notify" })).toBeNull();
	});
	test("the subscribers tab separates groups from users and omits personal preferences", () => {
		renderSubscribers();
		expect(screen.getByText("Subscribers")).toBeTruthy();
		expect(
			screen.getByText("Choose who gets notified when changes to the section or its articles are published."),
		).toBeTruthy();
		expect(screen.queryByText(settings.target.title, { exact: false })).toBeNull();
		const groups = screen.getByRole("group", { name: "Groups" });
		expect(within(groups).getByRole("combobox")).toBeTruthy();
		expect(within(groups).getByText("Choose which groups to subscribe to this section.")).toBeTruthy();
		const users = screen.getByRole("group", { name: "Users" });
		expect(within(users).getByRole("combobox")).toBeTruthy();
		expect(within(users).getByText("Choose which users to subscribe to this section.")).toBeTruthy();
		expect(screen.queryByRole("switch")).toBeNull();
		expect(screen.queryByRole("button", { name: "Notify" })).toBeNull();
	});

	test("a server response denying subscriber management hides recipients", () => {
		renderSubscribers(props({ canManage: false, subscribers: [] }));
		expect(screen.queryByRole("group", { name: "Groups" })).toBeNull();
		expect(screen.getByText("Subscriber management is unavailable")).toBeTruthy();
	});
	test("an editor without group management rights sees only the users field", () => {
		renderSubscribers(props({ canManage: true, canManageGroups: false, subscribers: [] }));
		expect(screen.queryByRole("group", { name: "Groups" })).toBeNull();
		expect(screen.getByRole("group", { name: "Users" })).toBeTruthy();
	});
	test.each([
		{ title: "Bank", path: "", kind: "catalog" },
		{ title: "Cards", path: "_index.md", kind: "section" },
	] as const)("inherited subscriptions show the source and disable local switches (%s)", (source) => {
		render(<NotificationSettingsView {...props({ via: [source] })} />);
		const switches = screen.getAllByRole("switch") as HTMLButtonElement[];
		expect(switches).toHaveLength(2);
		for (const sw of switches) expect(sw.disabled).toBe(true);
		expect(
			screen.getByText(
				source.kind === "catalog"
					? "You already receive notifications through your catalog subscription."
					: "You already receive notifications through a subscription to the parent section.",
			),
		).toBeTruthy();
		expect(screen.queryByText(`“${source.title}”`, { exact: false })).toBeNull();
		expect(screen.getByRole("button", { name: "Manage subscription" })).toBeTruthy();
	});
	test("an unset main branch explains where to select it and disables saving", () => {
		render(<NotificationSettingsView {...props({ mainBranch: null })} />);
		expect(screen.getByRole("alert").textContent).toContain("Catalogs in the workspace settings");
		expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
	});
	test("a failed save leaves the window open", async () => {
		const value = { ...props({ enabled: false }), save: jest.fn(async () => false) };
		render(<NotificationSettingsView {...value} />);
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(value.save).toHaveBeenCalled());
		expect(value.onClose).not.toHaveBeenCalled();
	});
	test.each([
		["article", "After changes to the article are published."],
		["section", "After changes to the section or its articles are published."],
		["catalog", "After changes to articles or sections in the catalog are published."],
	] as const)("describes what triggers notifications for %s", (nodeKind, description) => {
		const target = { ...settings.target, nodeKind, title: "QA test material" };
		render(<NotificationSettingsView {...props({ target })} />);
		expect(screen.getByRole("dialog").getAttribute("aria-describedby")).toBeTruthy();
		expect(screen.getByText("Notifications about changes and comments.")).toBeTruthy();
		expect(screen.queryByText(target.title, { exact: false })).toBeNull();
		expect(screen.getByText(description)).toBeTruthy();
	});
	test("catalog and leaf article scopes have no child-article switch", () => {
		const value = props({ target: { ...settings.target, nodeKind: "catalog" } });
		const { rerender } = render(<NotificationSettingsView {...value} />);
		expect(screen.queryByRole("switch", { name: "Include child articles" })).toBeNull();
		rerender(
			<NotificationSettingsView
				{...props({ hasChildren: false, target: { ...settings.target, nodeKind: "article" } })}
			/>,
		);
		expect(screen.queryByRole("switch", { name: "Include child articles" })).toBeNull();
	});
	test("disabled personal subscription locks comments", () => {
		const value = props();
		value.selection.enabled = false;
		render(<NotificationSettingsView {...value} />);
		const comments = screen.getByRole("switch", { name: "Comments and replies" }) as HTMLButtonElement;
		expect(comments.disabled).toBe(true);
	});
	test("an active direct group subscription disables local switches", () => {
		const value = props({
			via: [{ title: "Operators", path: settings.target.path, kind: "group" }],
		});
		render(<NotificationSettingsView {...value} />);
		const switches = screen.getAllByRole("switch") as HTMLButtonElement[];
		expect(switches).toHaveLength(2);
		for (const sw of switches) expect(sw.disabled).toBe(true);
		expect(screen.getByText("You receive notifications through the group “Operators”.")).toBeTruthy();
		expect(screen.queryByRole("button", { name: /Manage subscription/ })).toBeNull();
	});
	test("an embedded article refreshes its draft when the parent closes", () => {
		const value = props({ via: [{ title: "Parent", path: "", kind: "catalog", refPath: "parent" }] });
		render(
			<Dialog open>
				<NotificationSettingsView {...value} embeddedSaveButton={<button type="button">Save</button>} />
			</Dialog>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Manage subscription" }));
		expect(openNotificationSettings).toHaveBeenCalledWith("parent", value.retry);
		expect(value.onClose).not.toHaveBeenCalled();
	});

	test("opens the parent section’s settings from the inheritance message", () => {
		const onNavigateToParent = jest.fn();
		const value = props({
			via: [{ title: "Cards", path: "cards/_index.md", kind: "section", refPath: "catalog/cards/_index.md" }],
		});
		render(<NotificationSettingsView {...value} onNavigateToParent={onNavigateToParent} />);
		fireEvent.click(screen.getByRole("button", { name: "Manage subscription" }));
		expect(
			screen.getByText("You already receive notifications through a subscription to the parent section."),
		).toBeTruthy();
		expect(onNavigateToParent).toHaveBeenCalledWith("catalog/cards/_index.md");
	});
	test("combines multiple inherited parent subscriptions into a single alert opening personal settings", () => {
		const value = props({
			via: [
				{ title: "Product", path: "", kind: "catalog", refPath: "" },
				{
					title: "Releases",
					path: "releases/_index.md",
					kind: "section",
					refPath: "product/releases/_index.md",
				},
			],
		});
		render(<NotificationSettingsView {...value} />);
		const switches = screen.getAllByRole("switch") as HTMLButtonElement[];
		expect(switches).toHaveLength(2);
		for (const sw of switches) expect(sw.disabled).toBe(true);
		expect(
			screen.getByText(
				"You already receive notifications from multiple subscriptions: the catalog and section “Releases”.",
			),
		).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Manage subscriptions" }));
		expect(openPersonalNotificationSettings).toHaveBeenCalledWith(value.retry);
	});
	test("combines a parent subscription with a direct group subscription into one alert", () => {
		const value = props({
			via: [
				{ title: "Product", path: "", kind: "catalog", refPath: "" },
				{ title: "Security", path: settings.target.path, kind: "group" },
			],
		});
		render(<NotificationSettingsView {...value} />);
		const switches = screen.getAllByRole("switch") as HTMLButtonElement[];
		expect(switches).toHaveLength(2);
		for (const sw of switches) expect(sw.disabled).toBe(true);
		expect(
			screen.getByText(
				"You already receive notifications from multiple subscriptions: the catalog and group “Security”.",
			),
		).toBeTruthy();
		expect(screen.queryByText("Turning them off only affects you.", { exact: false })).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Manage subscriptions" }));
		expect(openPersonalNotificationSettings).toHaveBeenCalledWith(value.retry);
	});
	test("multiple active direct group subscriptions disable local switches and show a single informational alert without manage button", () => {
		const value = props({
			via: [
				{ title: "Backend", path: settings.target.path, kind: "group" },
				{ title: "Security", path: settings.target.path, kind: "group" },
			],
		});
		render(<NotificationSettingsView {...value} />);
		const switches = screen.getAllByRole("switch") as HTMLButtonElement[];
		expect(switches).toHaveLength(2);
		for (const sw of switches) expect(sw.disabled).toBe(true);
		expect(screen.getByText("You receive notifications through the groups “Backend” and “Security”.")).toBeTruthy();
		expect(screen.queryByRole("button", { name: /Manage subscription/ })).toBeNull();
	});
	test("a single direct group subscription disables local switches and shows an informational alert without manage button", () => {
		const value = props({
			via: [{ title: "Security", path: settings.target.path, kind: "group" }],
		});
		render(<NotificationSettingsView {...value} />);
		const switches = screen.getAllByRole("switch") as HTMLButtonElement[];
		expect(switches).toHaveLength(2);
		for (const sw of switches) expect(sw.disabled).toBe(true);
		expect(screen.getByText("You receive notifications through the group “Security”.")).toBeTruthy();
		expect(screen.queryByRole("button", { name: /Manage subscription/ })).toBeNull();
	});
	test.each([
		["mainBranch is unset", { mainBranch: null }],
		["legacy import is pending", { legacyImported: false }],
	] as const)("hides via alerts when %s", (_label, overrides) => {
		const value = props({
			...overrides,
			via: [{ title: "Product", path: "", kind: "catalog", refPath: "" }],
		});
		render(<NotificationSettingsView {...value} />);
		expect(screen.queryByText("You already receive notifications", { exact: false })).toBeNull();
		expect(screen.queryByRole("button", { name: "Manage subscription" })).toBeNull();
	});
	test("loading hides editable controls and blocks save", () => {
		const value = props();
		const { rerender } = render(<NotificationSettingsView {...value} loading selection={null} settings={null} />);
		expect(screen.getByRole("status", { name: "Loading..." })).toBeTruthy();
		expect(screen.queryByRole("switch")).toBeNull();
		expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
		rerender(<NotificationSettingsView {...value} />);
		expect(screen.queryByRole("status", { name: "Loading..." })).toBeNull();
		expect(screen.getByRole("switch", { name: "Receive notifications" })).toBeTruthy();
	});
	test("unavailable settings offer retry without saving", () => {
		const value = props();
		render(<NotificationSettingsView {...value} selection={null} settings={null} />);
		expect(screen.getByRole("heading", { name: "Couldn’t load notification settings" })).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Try again" }));
		expect(value.retry).toHaveBeenCalledTimes(1);
		expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
	});
	test("disables saving when notification settings have no edits", () => {
		const value = props();
		render(<NotificationSettingsView {...value} />);
		expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
	});
	test("saving disables preferences and footer actions", () => {
		render(<NotificationSettingsView {...props()} saving />);
		for (const control of screen.getAllByRole("switch")) expect((control as HTMLButtonElement).disabled).toBe(true);
		for (const name of ["Save", "Cancel"])
			expect((screen.getByRole("button", { name }) as HTMLButtonElement).disabled).toBe(true);
	});
	test("saving removal of the last subscriber closes the dialog once", async () => {
		const unchanged = props();
		const value = { ...unchanged, selection: { ...unchanged.selection, subscribers: [] } };
		render(<NotificationSettingsView {...value} />);
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(value.onClose).toHaveBeenCalledTimes(1));
	});
	test("a thrown save error is reported without closing the draft", async () => {
		const error = new Error("Offline");
		const value = { ...props({ enabled: false }), save: jest.fn().mockRejectedValue(error) };
		render(<NotificationSettingsView {...value} />);
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(value.notifyError).toHaveBeenCalledWith(error));
		expect(value.onClose).not.toHaveBeenCalled();
	});
	test("cancel closes without saving", () => {
		const value = props();
		render(<NotificationSettingsView {...value} />);
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(value.onClose).toHaveBeenCalledTimes(1);
		expect(value.save).not.toHaveBeenCalled();
	});
	test("a draft branch explains which published branch produces notifications", () => {
		render(<NotificationSettingsView {...props({ currentBranch: "draft" })} />);
		expect(screen.getByText("Notifications are sent for changes in the main branch “master”.")).toBeTruthy();
	});
});
