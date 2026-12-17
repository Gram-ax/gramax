import { randomUUID } from "node:crypto";
import { CloudInvitationError } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareAccessSave";
import {
	resetSharePopoverStore,
	useSharePopoverStore,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/sharePopoverStore";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { GroupSource } from "@ext/enterprise/components/admin/settings/workspace/components/access/components/group/types/GroupTypes";
import { GesError } from "@ext/enterprise/errors/GesError";
import { Page } from "@ext/enterprise/types/Page";
import { InviteMemberError } from "@ext/enterprise-cloud/GesCloudApi";
import GesCloudOrgSettingsPage from "@ext/enterprise-cloud/types/GesCloudOrgSettingsPage";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { act, fireEvent, render as renderUi, screen, waitFor, within } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { type ReactElement, useState } from "react";
import { SharePopoverContent, type SharePopoverContentProps } from "./SharePopoverContent";

const render = (ui: ReactElement) => renderUi(ui, { wrapper: TooltipProvider });

const mockClipboard = jest.fn();
beforeAll(() => {
	globalThis.crypto.randomUUID = randomUUID;
});
const mockToast = jest.fn();
jest.mock("@ui-kit/Toast", () => ({
	...jest.requireActual("@ui-kit/Toast"),
	toast: (...args: unknown[]) => mockToast(...args),
}));
jest.mock("@core-ui/utils/clipboard", () => ({ tryCopyToClipboard: (...args: unknown[]) => mockClipboard(...args) }));
jest.mock("@core-ui/hooks/useShareUrl", () => ({ useShareUrl: (path: string) => `https://editor.example/${path}` }));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (select: (state: unknown) => unknown) => select({ data: { link: { pathname: "catalog" } } }),
}));

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ path: "/catalog/article" }) }));
jest.mock("@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider", () => ({
	useArticlePropsStore: (select: (state: unknown) => unknown) =>
		select({ data: { ref: { path: "catalog/article.md" }, title: "Open article" } }),
}));
let mockStaticSiteCopyUrl: string | null = null;
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	default: {
		get value() {
			return { isArticle: true, conf: { staticSiteCopyUrl: mockStaticSiteCopyUrl } };
		},
	},
}));
let mockModified = 0;
jest.mock("@core-ui/ContextServices/GitIndexService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	default: { getOverview: () => ({ added: 0, deleted: 0, modified: mockModified }) },
}));
const mockTogglePublishPanel = jest.fn();
jest.mock("@ext/git/core/GitPublish/PublishPanel/usePublishPanel", () => ({
	usePublishPanel: () => ({ toggle: mockTogglePublishPanel }),
}));
let mockIsOffline = false;
jest.mock("@ext/errorHandlers/hooks/useIsOffline", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	default: () => mockIsOffline,
}));
jest.mock("@ui-kit/Icon", () => ({
	Icon: ({ icon, ...props }: { icon: string }) => <span {...props} data-icon={icon} />,
}));
jest.mock("./ShareLink", () => ({
	ShareLink: ({ target }: { target: { pathname: string; title?: string } }) => (
		<>
			<button type="button">Catalog link card</button>
			<output data-testid="share-target">{`${target.pathname} ${target.title}`}</output>
		</>
	),
}));
jest.mock("./WebPublishContent", () => ({ WebPublishContent: () => <div data-testid="web-publish" /> }));
let mockOrganizations: unknown[] = [];
jest.mock("@ext/enterprise-cloud/ui-logic/stores/GesCloudOrganizationStore/GesCloudOrganizationStore.provider", () => ({
	useGesCloudOrganizationStore: (select: (state: unknown) => unknown) => select({ organizations: mockOrganizations }),
}));
jest.mock("./ExportPopoverContent", () => ({
	ExportPopoverContent: ({
		itemRefPath,
		preferences,
		onPreferencesChange,
	}: {
		itemRefPath?: string;
		preferences: SharePopoverContentProps["preferences"];
		onPreferencesChange: SharePopoverContentProps["onPreferencesChange"];
	}) => (
		<div>
			<output data-testid="export-item">{itemRefPath}</output>
			<output data-testid="export-preferences">{JSON.stringify(preferences)}</output>
			<button onClick={() => onPreferencesChange({ exportFormat: "docx", exportLevel: "article" })} type="button">
				Change export
			</button>
		</div>
	),
}));

const props: SharePopoverContentProps = {
	access: null,
	accessError: false,
	membersError: false,
	canEditAccess: true,
	canLoadAccess: true,
	canManageCloudEditors: false,
	currentUserEmail: "admin@example.com",
	isCurrentCatalogOwner: false,
	editorSeats: null,
	organizationMembers: [],
	enterpriseGroups: {},
	isNotificationsEnabled: true,
	isCheckNotificationsEnabledPending: false,
	preferences: {
		tab: "share",
		shareLevel: "catalog",
		exportLevel: "catalog",
		exportFormat: "pdf",
		webPublishLevel: "catalog",
	},
	onPreferencesChange: jest.fn(),
	isCloud: true,
	isSaving: false,
	isOpenSource: false,
	isUnpublished: false,
	onAccessChange: jest.fn(),
	onReloadAccess: jest.fn(),
	isCloseRequested: false,
	onCloseRequestResolved: jest.fn(),
	onUnsentInvitationsChange: jest.fn(),
	onPublishCatalog: jest.fn(),
};

/** Keeps the preferences as `ShareComponent` does: the popover reads its tab and levels from them. */
const WithPreferences = (overrides: Partial<SharePopoverContentProps>) => {
	const [preferences, setPreferences] = useState({ ...props.preferences, ...overrides.preferences });
	return (
		<SharePopoverContent
			{...props}
			{...overrides}
			onPreferencesChange={(changed) => setPreferences((current) => ({ ...current, ...changed }))}
			preferences={preferences}
		/>
	);
};

it("copies the catalog link instead of the currently open article URL", async () => {
	mockClipboard.mockResolvedValue(true);
	render(<SharePopoverContent {...props} />);
	fireEvent.click(screen.getByRole("button", { name: /copy link/i }));
	await waitFor(() =>
		expect(mockClipboard).toHaveBeenCalledWith("https://editor.example/catalog", { showPopover: false }),
	);
});

it("opens workspace user settings for a GES workspace admin", () => {
	const addModal = jest.spyOn(ModalToOpenService, "addModal").mockReturnValue("workspace-settings");
	try {
		render(<SharePopoverContent {...props} canManageCloudEditors gesUrl="https://ges.example" isCloud={false} />);
		fireEvent.click(screen.getByRole("button", { name: "Workspace user settings" }));
		expect(addModal).toHaveBeenCalledWith(
			ModalToOpen.GesAdmin,
			expect.objectContaining({ gesUrl: "https://ges.example", link: { page: Page.USERS } }),
		);
	} finally {
		addModal.mockRestore();
	}
});

it("hides workspace user settings from a GES catalog owner without workspace admin rights", () => {
	render(<SharePopoverContent {...props} gesUrl="https://ges.example" isCloud={false} isCurrentCatalogOwner />);
	expect(screen.queryByRole("button", { name: "Workspace user settings" })).toBeNull();
});

it("keeps the role dropdown open when Cloud access data finishes loading", async () => {
	const scrollIntoView = Element.prototype.scrollIntoView;
	Element.prototype.scrollIntoView = jest.fn();
	let finishLoading: (value: Partial<SharePopoverContentProps>) => void;
	const loading = new Promise<Partial<SharePopoverContentProps>>((resolve) => {
		finishLoading = resolve;
	});
	const { rerender } = render(<SharePopoverContent {...props} />);
	const select = screen.getByRole("combobox");
	fireEvent.keyDown(select, { key: "Enter" });
	await waitFor(() => expect(screen.getByRole("listbox")).toBeTruthy());
	await act(async () => {
		finishLoading({
			canManageCloudEditors: true,
			editorSeats: { count: 3, editors: [] },
			organizationMembers: [{ email: "admin@example.com", type: "user", isAdmin: true, aiAgentAccess: false }],
		});
		rerender(<SharePopoverContent {...props} {...(await loading)} />);
	});
	expect(screen.getByRole("listbox")).toBeTruthy();
	expect(screen.getByRole("combobox", { hidden: true })).toBe(select);
	Element.prototype.scrollIntoView = scrollIntoView;
});

it("names the share level switch for sharing and remembers the chosen level", () => {
	const onPreferencesChange = jest.fn();
	render(<SharePopoverContent {...props} onPreferencesChange={onPreferencesChange} />);
	const levels = screen.getByRole("tablist", { name: "What to share" });
	expect(screen.queryByRole("tablist", { name: "Export level" })).toBeNull();
	fireEvent.mouseDown(within(levels).getByRole("tab", { name: "Article" }), { button: 0 });
	expect(onPreferencesChange).toHaveBeenCalledWith({ shareLevel: "article" });
});

it("shares and exports the tree item a menu opened the popover for, and else the open article", () => {
	resetSharePopoverStore();
	const { rerender } = render(
		<SharePopoverContent {...props} preferences={{ ...props.preferences, tab: "share", shareLevel: "article" }} />,
	);
	expect(screen.getByTestId("share-target").textContent).toBe("/catalog/article Open article");

	const item = { ref: { path: "catalog/other.md" }, pathname: "/catalog/other", title: "Other" } as ItemLink;
	act(() => useSharePopoverStore.getState().open({}, item));
	rerender(
		<SharePopoverContent {...props} preferences={{ ...props.preferences, tab: "share", shareLevel: "article" }} />,
	);
	expect(screen.getByTestId("share-target").textContent).toBe("/catalog/other Other");
	rerender(<SharePopoverContent {...props} preferences={{ ...props.preferences, tab: "export" }} />);
	expect(screen.getByTestId("export-item").textContent).toBe("catalog/other.md");
	act(() => resetSharePopoverStore());
	expect(screen.getByTestId("export-item").textContent).toBe("catalog/article.md");
});

it("shows the tab and the export choices the preferences hold", () => {
	render(<WithPreferences preferences={{ ...props.preferences, tab: "export" }} />);
	fireEvent.click(screen.getByRole("button", { name: "Change export" }));
	fireEvent.click(screen.getByRole("radio", { name: "Share" }));
	expect(screen.queryByTestId("export-preferences")).toBeNull();
	fireEvent.click(screen.getByRole("radio", { name: "Export" }));
	expect(JSON.parse(screen.getByTestId("export-preferences").textContent ?? "")).toMatchObject({
		exportFormat: "docx",
		exportLevel: "article",
	});
});

it("puts the current catalog owner first and displays Owner even when they are an administrator", () => {
	render(
		<SharePopoverContent
			{...props}
			access={{
				users: [
					{ value: "other@example.com", role: "reader" },
					{ value: "owner@example.com", role: "reader" },
					{ value: "Owner@example.com", role: "catalogOwner" },
				],
				groups: [],
			}}
			currentUserEmail="OWNER@example.com"
			organizationMembers={[
				{ email: "admin@example.com", type: "user", isAdmin: true, aiAgentAccess: false },
				{ email: "owner@example.com", type: "user", isAdmin: true, aiAgentAccess: false },
			]}
		/>,
	);
	const owner = screen.getByText("Owner@example.com");
	const admin = screen.getByText("admin@example.com");
	expect(owner.compareDocumentPosition(admin) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	const row = owner.closest(".flex.min-w-0.gap-3");
	expect(row?.textContent).toContain("Owner");
	expect(row?.querySelector('[role="combobox"]')).toBeNull();
});

it("preserves drafts across a failed member refresh and disables access controls until retry", () => {
	const member = { email: "person@example.com", type: "user" as const, aiAgentAccess: false };
	const initial = {
		...props,
		canManageCloudEditors: true,
		access: { users: [], groups: [] },
		organizationMembers: [member],
	};
	const { rerender } = render(<SharePopoverContent {...initial} />);
	const input = screen.getByPlaceholderText("Invite by name or email");
	fireEvent.change(input, { target: { value: member.email } });
	fireEvent.keyDown(input, { key: "Enter" });
	expect(screen.getByText("Not sent")).toBeTruthy();
	rerender(<SharePopoverContent {...initial} membersError organizationMembers={[]} />);
	expect(screen.getByText("Not sent")).toBeTruthy();
	expect((screen.getByPlaceholderText("Invite by name or email") as HTMLInputElement).disabled).toBe(false);
	expect(screen.getByPlaceholderText("Invite by name or email").closest("fieldset")?.disabled).toBe(true);
	rerender(<SharePopoverContent {...initial} />);
	expect(screen.getByText("Not sent")).toBeTruthy();
});

it.each([
	["the catalog access", { accessError: true }],
	["the organization members", { membersError: true }],
	["both", { accessError: true, membersError: true }],
])("offers one retry when %s could not be loaded", (_, errors) => {
	const onReloadAccess = jest.fn().mockResolvedValue(undefined);
	render(<SharePopoverContent {...props} {...errors} onReloadAccess={onReloadAccess} />);

	fireEvent.click(screen.getByRole("button", { name: "Retry" }));

	expect(onReloadAccess).toHaveBeenCalledTimes(1);
});

it("shows the effective group-derived catalog owner even without a direct access entry", () => {
	render(
		<SharePopoverContent
			{...props}
			access={{ users: [{ value: "other@example.com", role: "reader" }], groups: [] }}
			currentUserEmail="owner@example.com"
			isCurrentCatalogOwner
			organizationMembers={[{ email: "owner@example.com", type: "user", isAdmin: true, aiAgentAccess: false }]}
		/>,
	);
	const owner = screen.getByText("owner@example.com");
	const other = screen.getByText("other@example.com");
	expect(owner.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	expect(owner.closest(".flex.min-w-0.gap-3")?.textContent).toContain("Owner");
});

it("names the catalog owner without a direct access entry by their organization name", () => {
	render(
		<SharePopoverContent
			{...props}
			access={{ users: [], groups: [] }}
			currentUserEmail="owner@example.com"
			isCurrentCatalogOwner
			organizationMembers={[
				{ email: "owner@example.com", name: "Olga Owner", type: "user", isAdmin: true, aiAgentAccess: false },
			]}
		/>,
	);
	expect(screen.getByText("Olga Owner").closest(".flex.min-w-0.gap-3")?.textContent).toContain("Owner");
});

// The full label of a truncated role comes from TextOverflowTooltip, whose own tests cover the tooltip.
it("keeps long role labels inside shrinkable controls, truncated", () => {
	render(
		<SharePopoverContent
			{...props}
			access={{ users: [{ value: "person@example.com", role: "catalogOwner" }], groups: [] }}
		/>,
	);
	const row = screen.getByText("person@example.com").closest(".flex.min-w-0.gap-3");
	const select = row.querySelector('[role="combobox"]');
	expect(select.querySelector(".truncate")?.textContent).toBe("Catalog owner");
	expect(select.parentElement.parentElement.className).toContain("max-w-[55%]");
	const inviteSelect = screen.getByRole("combobox", { name: "Role of invited people" });
	expect(inviteSelect.querySelector(".truncate")?.textContent).toBeTruthy();
});

it.each([
	["Reader", "resolve"],
	["Reader", "reject"],
	["Remove", "resolve"],
	["Remove", "reject"],
] as const)("shows a spinner while %s is saved (%s)", async (option, outcome) => {
	const scrollIntoView = Element.prototype.scrollIntoView;
	Element.prototype.scrollIntoView = jest.fn();
	let complete: () => void;
	const request = new Promise<void>((resolve, reject) => {
		complete = outcome === "resolve" ? resolve : () => reject(new Error("save failed"));
	});
	const onAccessChange = jest.fn(() => request);
	render(
		<SharePopoverContent
			{...props}
			access={{ users: [{ value: "person@example.com", role: "editor" }], groups: [] }}
			onAccessChange={onAccessChange}
			organizationMembers={[{ email: "person@example.com", type: "user", aiAgentAccess: true }]}
		/>,
	);
	expect(screen.queryByText("AI available")).toBeNull();
	const row = screen.getByText("person@example.com").closest(".flex.min-w-0.gap-3");
	const select = row.querySelector('[role="combobox"]') as HTMLElement;
	fireEvent.keyDown(select, { key: "Enter" });
	await waitFor(() => expect(screen.getByRole("listbox")).toBeTruthy());
	fireEvent.click(screen.getByRole("option", { name: new RegExp(option, "i") }));
	await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
	expect(row.querySelector('[data-testid="share-role-saving"]')).toBeTruthy();
	expect(select.getAttribute("data-disabled")).not.toBeNull();
	expect(select.textContent).toContain(option === "Remove" ? "Editor" : option);
	await act(async () => {
		complete();
		await request.catch(() => undefined);
	});
	await waitFor(() => expect(row.querySelector('[data-testid="share-role-saving"]')).toBeNull());
	expect(select.getAttribute("data-disabled")).toBeNull();
	if (outcome === "reject") expect(select.textContent).toContain("Editor");
	Element.prototype.scrollIntoView = scrollIntoView;
});

describe("Inviting a member without an editor license by a GES catalog owner", () => {
	it("adds the member as a draft", () => {
		const reader = { email: "reader@example.com", type: "user" as const, aiAgentAccess: false };
		render(
			<SharePopoverContent
				{...props}
				access={{ users: [], groups: [] }}
				editorSeats={{ count: 2, editors: ["editor@example.com"] }}
				isCloud={false}
				organizationMembers={[reader]}
			/>,
		);
		const input = screen.getByPlaceholderText("Group, user or email");
		fireEvent.change(input, { target: { value: reader.email } });
		fireEvent.keyDown(input, { key: "Enter" });
		expect(screen.getByText("Not sent")).toBeTruthy();
	});
});

describe("Catalog roles of GES Cloud organization members", () => {
	const user = (email: string) => ({ email, type: "user" as const, aiAgentAccess: false });
	const invite = (email: string) => ({ email, id: email, type: "invite" as const, aiAgentAccess: false });
	const cloudAdmin = {
		...props,
		canManageCloudEditors: true,
		editorSeats: { count: 10, editors: ["editor@example.com", "invited-editor@example.com"] },
		organizationMembers: [
			{ ...user("admin@example.com"), isAdmin: true },
			user("reader@example.com"),
			user("editor@example.com"),
			user("new-reader@example.com"),
			invite("invited-reader@example.com"),
			invite("invited-editor@example.com"),
		],
		access: {
			users: ["reader", "editor", "invited-reader", "invited-editor"].map((name) => ({
				value: `${name}@example.com`,
				role: "reader" as const,
			})),
			groups: [],
		},
	};
	const openRoles = async (combobox: Element) => {
		fireEvent.keyDown(combobox, { key: "Enter" });
		await waitFor(() => expect(screen.getByRole("listbox")).toBeTruthy());
	};
	const rowRoles = (email: string) =>
		screen.getByText(email).closest(".flex.min-w-0.gap-3").querySelector('[role="combobox"]');
	const option = (name: string) => screen.getByRole("option", { name: new RegExp(`^${name}`) });
	let scrollIntoView: typeof Element.prototype.scrollIntoView;

	beforeEach(() => {
		scrollIntoView = Element.prototype.scrollIntoView;
		Element.prototype.scrollIntoView = jest.fn();
	});

	afterEach(() => {
		Element.prototype.scrollIntoView = scrollIntoView;
	});

	it.each(["reader@example.com", "invited-reader@example.com"])(
		"offers %s, a reader of the organization, only the reader role and removal",
		async (email) => {
			render(<SharePopoverContent {...cloudAdmin} />);
			await openRoles(rowRoles(email));
			expect(option("Editor").getAttribute("aria-disabled")).toBe("true");
			expect(option("Catalog owner").getAttribute("aria-disabled")).toBe("true");
			expect(option("Editor").textContent).toContain("Only for organization editors");
			expect(option("Reader").getAttribute("aria-disabled")).toBeNull();
			expect(option("Remove access").getAttribute("aria-disabled")).toBeNull();
		},
	);

	it.each(["editor@example.com", "invited-editor@example.com"])(
		"makes %s, an editor of the organization, a catalog editor without changing the organization role",
		async (email) => {
			const onAccessChange = jest.fn().mockResolvedValue(undefined);
			render(<SharePopoverContent {...cloudAdmin} onAccessChange={onAccessChange} />);
			await openRoles(rowRoles(email));
			expect(option("Catalog owner").getAttribute("aria-disabled")).toBeNull();
			fireEvent.click(option("Editor"));
			await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
			const [access, promotions] = onAccessChange.mock.calls[0];
			expect(access.users).toContainEqual({ value: email, role: "editor" });
			expect(promotions).toBeUndefined();
		},
	);

	it("adds an organization reader as a reader when Editor is chosen, without an organization role change", async () => {
		const onAccessChange = jest.fn().mockResolvedValue(undefined);
		render(<SharePopoverContent {...cloudAdmin} onAccessChange={onAccessChange} />);
		const input = screen.getByPlaceholderText("Invite by name or email");
		await openRoles(input.parentElement.parentElement.querySelector('[role="combobox"]'));
		fireEvent.click(option("Editor"));
		fireEvent.change(input, { target: { value: "new-reader@example.com" } });
		fireEvent.keyDown(input, { key: "Enter" });
		fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));
		await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
		const [access, promotions] = onAccessChange.mock.calls[0];
		expect(access.users).toContainEqual({ value: "new-reader@example.com", role: "reader" });
		expect(promotions).toEqual([]);
	});
});

describe("Invitations of new emails to a GES Cloud catalog", () => {
	const cloudAdmin = {
		...props,
		canManageCloudEditors: true,
		editorSeats: { count: 2, editors: ["editor@example.com"] },
		organizationMembers: [
			{ email: "admin@example.com", type: "user" as const, isAdmin: true, aiAgentAccess: false },
			{ email: "editor@example.com", type: "user" as const, aiAgentAccess: false },
		],
		access: { users: [{ value: "editor@example.com", role: "editor" as const }], groups: [] },
	};
	const input = () => screen.getByPlaceholderText("Invite by name or email");
	const inviteRoles = () => input().parentElement.parentElement.querySelector('[role="combobox"]');
	const openInviteRoles = async () => {
		fireEvent.keyDown(inviteRoles(), { key: "Enter" });
		await waitFor(() => expect(screen.getByRole("listbox")).toBeTruthy());
	};
	const inviteRole = (name: string) => screen.getByRole("option", { name: new RegExp(`^${name}`) });
	const chooseInviteRole = async (name: string) => {
		await openInviteRoles();
		fireEvent.click(inviteRole(name));
	};
	const invite = (emails: string) => {
		fireEvent.change(input(), { target: { value: emails } });
		fireEvent.keyDown(input(), { key: "Enter" });
	};
	const draftRole = (email: string) =>
		screen.getByText(email).closest(".flex.min-w-0.gap-3").querySelector('[role="combobox"]').textContent;
	let scrollIntoView: typeof Element.prototype.scrollIntoView;

	beforeEach(() => {
		scrollIntoView = Element.prototype.scrollIntoView;
		Element.prototype.scrollIntoView = jest.fn();
	});

	afterEach(() => {
		Element.prototype.scrollIntoView = scrollIntoView;
	});

	it("offers a new email as an invitation to the organization and adds it as a draft", () => {
		render(<SharePopoverContent {...cloudAdmin} />);
		fireEvent.change(input(), { target: { value: "new@example.com" } });
		expect(screen.getByText("Invite to the organization")).toBeTruthy();
		fireEvent.keyDown(input(), { key: "Enter" });
		expect(screen.getByText("new@example.com")).toBeTruthy();
		expect(screen.getByText("Not sent")).toBeTruthy();
		expect(screen.queryByText(/added as a reader/)).toBeNull();
	});

	it("shows the free seat count under Editor and uses Editor by default while a seat is free", async () => {
		render(<SharePopoverContent {...cloudAdmin} />);
		expect(inviteRoles().textContent).toBe("Editor");
		await openInviteRoles();
		expect(inviteRole("Editor").textContent).toContain("1 seat available out of 2");
		expect(inviteRole("Catalog owner").textContent).toContain("Manages catalog access");
	});

	it.each(["Add", "Add seats · 6 of 6 editors"])("opens billing from %s when no seats are left", async (label) => {
		const addModal = jest.spyOn(ModalToOpenService, "addModal").mockReturnValue("billing-modal");
		try {
			const fullSeats = { count: 6, editors: Array.from({ length: 6 }, (_, i) => `editor${i}@example.com`) };
			const { rerender } = render(<SharePopoverContent {...cloudAdmin} />);
			await chooseInviteRole("Editor");
			expect(inviteRoles().textContent).toBe("Editor");
			rerender(<SharePopoverContent {...cloudAdmin} editorSeats={fullSeats} />);
			expect(inviteRoles().textContent).toBe("Reader");
			await openInviteRoles();
			expect(inviteRole("Editor").getAttribute("aria-disabled")).toBe("true");
			expect(inviteRole("Catalog owner").getAttribute("aria-disabled")).toBe("true");
			expect(inviteRole("Editor").textContent).toContain("All 6 seats are occupied");
			expect(screen.getByRole("option", { name: "Add seats · 6 of 6 editors" })).toBeTruthy();
			const billing = screen.getByRole("option", { name: label });
			if (label === "Add") fireEvent.keyDown(billing, { key: "Enter" });
			else fireEvent.click(billing);
			await waitFor(() =>
				expect(addModal).toHaveBeenCalledWith(
					ModalToOpen.GesCloudOrganizationSettings,
					expect.objectContaining({ initialPage: GesCloudOrgSettingsPage.BILLING }),
				),
			);
			expect(screen.queryByRole("listbox")).toBeNull();
			expect(inviteRoles().textContent).toBe("Reader");
		} finally {
			addModal.mockRestore();
		}
	});

	it("still offers Editor and Catalog owner to an existing organization editor when all seats are occupied", async () => {
		const email = "other-editor@example.com";
		render(
			<SharePopoverContent
				{...cloudAdmin}
				editorSeats={{ count: 2, editors: ["editor@example.com", email] }}
				organizationMembers={[...cloudAdmin.organizationMembers, { email, type: "user", aiAgentAccess: false }]}
			/>,
		);
		fireEvent.change(input(), { target: { value: email } });
		await openInviteRoles();
		expect(inviteRole("Editor").getAttribute("aria-disabled")).toBeNull();
		expect(inviteRole("Catalog owner").getAttribute("aria-disabled")).toBeNull();
		fireEvent.click(inviteRole("Editor"));
		fireEvent.keyDown(input(), { key: "Enter" });
		expect(draftRole(email)).toBe("Editor");
		expect(inviteRoles().textContent).toBe("Reader");
	});

	it("drafts an organization reader as a reader by default and says why", () => {
		const email = "org-reader@example.com";
		render(
			<SharePopoverContent
				{...cloudAdmin}
				organizationMembers={[...cloudAdmin.organizationMembers, { email, type: "user", aiAgentAccess: false }]}
			/>,
		);
		invite(email);
		expect(draftRole(email)).toBe("Reader");
		const draft = screen.getByText(email).closest(".flex.min-w-0.gap-3");
		expect(within(draft as HTMLElement).getByText("Not an organization editor — added as a reader")).toBeTruthy();
	});

	it("sends a new editor as an invitation with the catalog access", async () => {
		const onAccessChange = jest.fn().mockResolvedValue(undefined);
		render(<SharePopoverContent {...cloudAdmin} onAccessChange={onAccessChange} />);
		await chooseInviteRole("Editor");
		invite("new@example.com");
		fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));
		await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
		const [access, promotions, invitations] = onAccessChange.mock.calls[0];
		expect(access.users).toContainEqual({ value: "new@example.com", role: "editor" });
		expect(promotions).toEqual([]);
		expect(invitations).toEqual([{ email: "new@example.com", workspaceRole: "editor" }]);
	});

	it("invites a new person as a reader once the editor seats run out", async () => {
		render(<SharePopoverContent {...cloudAdmin} />);
		await chooseInviteRole("Editor");
		invite("first@example.com, second@example.com");
		expect(draftRole("first@example.com")).toContain("Editor");
		expect(draftRole("second@example.com")).toContain("Reader");
		const secondDraft = screen.getByText("second@example.com").closest(".flex.min-w-0.gap-3");
		expect(within(secondDraft as HTMLElement).getByText("No seats available — added as a reader")).toBeTruthy();
	});

	it("keeps only the people who were not invited as drafts and names them with the reason", async () => {
		const cause = new InviteMemberError("seats", "SeatPurchaseRequired");
		const onAccessChange = jest
			.fn()
			.mockRejectedValue(new CloudInvitationError(["second@example.com"], true, { cause }));
		render(<SharePopoverContent {...cloudAdmin} onAccessChange={onAccessChange} />);
		invite("first@example.com, second@example.com");
		fireEvent.click(screen.getByRole("button", { name: "Send invitations" }));
		await waitFor(() => expect(screen.queryByText("first@example.com")).toBeNull());
		expect(screen.getByText("second@example.com")).toBeTruthy();
		expect(screen.getAllByText("Not sent")).toHaveLength(1);
		expect(mockToast).toHaveBeenCalledWith(
			"Not invited: second@example.com.",
			expect.objectContaining({ description: expect.stringContaining("All paid editor seats are taken") }),
		);
	});
});

describe("Unsent invitations", () => {
	const member = { email: "person@example.com", type: "user" as const, aiAgentAccess: false };
	const invited = { email: "invited@example.com", id: "invite-1", type: "invite" as const, aiAgentAccess: false };
	const withDraftAccess = {
		...props,
		canManageCloudEditors: true,
		access: { users: [{ value: invited.email, role: "reader" as const }], groups: [] },
		organizationMembers: [member, invited],
	};
	const addDraft = () => {
		const input = screen.getByPlaceholderText("Invite by name or email");
		fireEvent.change(input, { target: { value: member.email } });
		fireEvent.keyDown(input, { key: "Enter" });
	};

	beforeEach(() => jest.clearAllMocks());

	it("captions drafts and invitations that are not accepted yet", () => {
		render(<SharePopoverContent {...withDraftAccess} />);
		addDraft();
		expect(screen.getByText("Will receive an email after sending")).toBeTruthy();
		expect(screen.getByText("Invitation not accepted yet")).toBeTruthy();
	});

	it("lists user drafts after the owner and administrators, before existing participants", () => {
		const ownerEmail = "owner@example.com";
		const firstAdmin = { email: "a-admin@example.com", type: "user" as const, isAdmin: true, aiAgentAccess: false };
		const secondAdmin = { ...firstAdmin, email: "z-admin@example.com" };
		render(
			<SharePopoverContent
				{...withDraftAccess}
				access={{
					...withDraftAccess.access,
					users: [...withDraftAccess.access.users, { value: ownerEmail, role: "catalogOwner" }],
				}}
				currentUserEmail={ownerEmail}
				organizationMembers={[...withDraftAccess.organizationMembers, firstAdmin, secondAdmin]}
			/>,
		);
		addDraft();

		const users = screen.getByText("Users with access").closest("section");
		expect(
			within(users)
				.getAllByText(/@example\.com$/)
				.map((email) => email.textContent),
		).toEqual([ownerEmail, firstAdmin.email, secondAdmin.email, member.email, invited.email]);
	});

	it("shows the send button only while an invitation is unsent", async () => {
		const onAccessChange = jest.fn().mockResolvedValue(undefined);
		render(<SharePopoverContent {...withDraftAccess} onAccessChange={onAccessChange} />);
		expect(screen.queryByRole("button", { name: "Send invitation" })).toBeNull();
		addDraft();
		const button = screen.getByRole("button", { name: "Send invitation" });
		fireEvent.click(button);
		await waitFor(() => expect(screen.queryByText("Not sent")).toBeNull());
		expect(onAccessChange).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole("button", { name: "Send invitation" })).toBeNull();
	});

	it("keeps drafts when switching to export and back", () => {
		render(<WithPreferences {...withDraftAccess} />);
		addDraft();
		fireEvent.click(screen.getByRole("radio", { name: "Export" }));
		expect(screen.getByTestId("export-preferences")).toBeTruthy();
		fireEvent.click(screen.getByRole("radio", { name: "Share" }));
		expect(screen.getByText("Not sent")).toBeTruthy();
	});

	it("reports drafts and discards them from the close dialog", () => {
		const { rerender } = render(<SharePopoverContent {...withDraftAccess} />);
		addDraft();
		expect(props.onUnsentInvitationsChange).toHaveBeenLastCalledWith(true);
		rerender(<SharePopoverContent {...withDraftAccess} isCloseRequested />);
		expect(screen.getByText("Invitations not sent")).toBeTruthy();
		expect(screen.getByText(/You added 1 user but did not send the invitation/)).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Don't send" }));
		expect(props.onCloseRequestResolved).toHaveBeenCalledWith(true);
		expect(props.onUnsentInvitationsChange).toHaveBeenLastCalledWith(false);
	});

	it("sends drafts from the close dialog before closing", async () => {
		const onAccessChange = jest.fn().mockResolvedValue(undefined);
		const { rerender } = render(<SharePopoverContent {...withDraftAccess} onAccessChange={onAccessChange} />);
		addDraft();
		rerender(<SharePopoverContent {...withDraftAccess} isCloseRequested onAccessChange={onAccessChange} />);
		fireEvent.click(screen.getByRole("button", { name: "Send" }));
		await waitFor(() => expect(props.onCloseRequestResolved).toHaveBeenCalledWith(true));
		expect(onAccessChange).toHaveBeenCalledTimes(1);
	});

	it("keeps the popover open when sending from the close dialog fails", async () => {
		const onAccessChange = jest.fn().mockRejectedValue(new Error("offline"));
		const { rerender } = render(<SharePopoverContent {...withDraftAccess} onAccessChange={onAccessChange} />);
		addDraft();
		rerender(<SharePopoverContent {...withDraftAccess} isCloseRequested onAccessChange={onAccessChange} />);
		fireEvent.click(screen.getByRole("button", { name: "Send" }));
		await waitFor(() => expect(props.onCloseRequestResolved).toHaveBeenCalledWith(false));
		expect(screen.getByText("Not sent")).toBeTruthy();
	});
});

describe("Unpublished changes", () => {
	beforeEach(() => {
		mockModified = 1;
		mockTogglePublishPanel.mockClear();
	});

	afterEach(() => {
		mockModified = 0;
		mockIsOffline = false;
	});

	it("opens publishing from the warning", () => {
		render(<SharePopoverContent {...props} />);
		fireEvent.click(screen.getByRole("button", { name: "Go to publishing" }));
		expect(mockTogglePublishPanel).toHaveBeenCalledTimes(1);
	});

	it("disables the way to publishing while offline", () => {
		mockIsOffline = true;
		render(
			<TooltipProvider>
				<SharePopoverContent {...props} />
			</TooltipProvider>,
		);
		const goToPublishing = screen.getByRole("button", { name: "Go to publishing" });
		expect(goToPublishing).toHaveProperty("disabled", true);
		fireEvent.click(goToPublishing);
		expect(mockTogglePublishPanel).not.toHaveBeenCalled();
	});
});

describe("Names of people with access in GES", () => {
	const gesAccess = {
		...props,
		isCloud: false,
		currentUserEmail: "owner@example.com",
		access: { users: [{ value: "ivan.petrov@example.com", role: "reader" as const }], groups: [] },
	};

	it("shows user row skeletons inside the Users section until SSO returns the names", async () => {
		let resolveNames: (users: Array<{ email: string; name: string }>) => void = () => undefined;
		const lookupMemberNames = jest.fn(
			() =>
				new Promise<Array<{ email: string; name: string }>>((resolve) => {
					resolveNames = resolve;
				}),
		);
		render(<SharePopoverContent {...gesAccess} lookupMemberNames={lookupMemberNames} />);
		expect(screen.getByText("Users with access")).toBeTruthy();
		expect(screen.getAllByTestId("access-user-row-skeleton").length).toBeGreaterThan(0);
		expect(screen.queryByText("ivan.petrov")).toBeNull();
		expect(screen.queryByText("ivan.petrov@example.com")).toBeNull();
		expect(screen.queryByText("owner")).toBeNull();
		await act(async () => {
			resolveNames([{ email: "Ivan.Petrov@example.com", name: "Ivan Petrov" }]);
		});
		expect(screen.queryByTestId("access-user-row-skeleton")).toBeNull();
		expect(screen.getByText("Ivan Petrov")).toBeTruthy();
		expect(screen.queryByText("ivan.petrov")).toBeNull();
	});

	it("shows the SSO name of a person who already has access", async () => {
		const lookupMemberNames = jest
			.fn()
			.mockResolvedValue([{ email: "Ivan.Petrov@example.com", name: "Ivan Petrov" }]);
		render(<SharePopoverContent {...gesAccess} lookupMemberNames={lookupMemberNames} />);
		expect(await screen.findByText("Ivan Petrov")).toBeTruthy();
		expect(lookupMemberNames).toHaveBeenCalledWith(["ivan.petrov@example.com", "owner@example.com"]);
	});

	it("does not ask SSO again when the access reloads with the same people", async () => {
		const lookupMemberNames = jest.fn().mockResolvedValue([]);
		const { rerender } = render(<SharePopoverContent {...gesAccess} lookupMemberNames={lookupMemberNames} />);
		await waitFor(() => expect(lookupMemberNames).toHaveBeenCalledTimes(1));
		rerender(
			<SharePopoverContent
				{...gesAccess}
				access={{ users: [{ value: "ivan.petrov@example.com", role: "reader" }], groups: [] }}
				lookupMemberNames={lookupMemberNames}
			/>,
		);
		await act(async () => undefined);
		expect(lookupMemberNames).toHaveBeenCalledTimes(1);
	});

	it("keeps the email and reports no error when SSO cannot give the names", async () => {
		const lookupMemberNames = jest.fn().mockRejectedValue(new Error("SSO unavailable"));
		render(<SharePopoverContent {...gesAccess} lookupMemberNames={lookupMemberNames} />);
		await waitFor(() => expect(lookupMemberNames).toHaveBeenCalledTimes(1));
		expect(await screen.findByText("ivan.petrov")).toBeTruthy();
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("shows user row skeletons in GES Cloud while organization members are loading", () => {
		const { rerender } = render(
			<SharePopoverContent
				{...props}
				access={{ users: [{ value: "ivan.petrov@example.com", role: "reader" }], groups: [] }}
				isCloud
				isMembersPending
				organizationMembers={[]}
			/>,
		);

		expect(screen.getByText("Users with access")).toBeTruthy();
		expect(screen.getAllByTestId("access-user-row-skeleton").length).toBeGreaterThan(0);
		expect(screen.queryByText("ivan.petrov@example.com")).toBeNull();

		rerender(
			<SharePopoverContent
				{...props}
				access={{ users: [{ value: "ivan.petrov@example.com", role: "reader" }], groups: [] }}
				isCloud
				isMembersPending={false}
				organizationMembers={[
					{
						email: "ivan.petrov@example.com",
						name: "Ivan Petrov",
						type: "user",
						isAdmin: false,
						isOwner: false,
						aiAgentAccess: false,
					},
				]}
			/>,
		);

		expect(screen.queryByTestId("access-user-row-skeleton")).toBeNull();
		expect(screen.getByText("Ivan Petrov")).toBeTruthy();
	});

	it("shows a user row skeleton in GES Cloud even before access rows arrive", () => {
		render(
			<SharePopoverContent
				{...props}
				access={{ users: [], groups: [] }}
				isCloud
				isMembersPending
				organizationMembers={[]}
			/>,
		);

		expect(screen.getAllByTestId("access-user-row-skeleton")).toHaveLength(1);
	});
});

// The access as it goes over the wire: an undefined field is not sent.
const sentAccess = (onAccessChange: jest.Mock) => JSON.parse(JSON.stringify(onAccessChange.mock.calls[0][0]));

describe("Invitations saved to GES", () => {
	const addGesDraft = () => {
		const input = screen.getByPlaceholderText("Group, user or email");
		fireEvent.change(input, { target: { value: "ivan@example.com" } });
		fireEvent.keyDown(input, { key: "Enter" });
	};

	it("shows a disabled spinner while the GES database status is loading", () => {
		render(
			<SharePopoverContent
				{...props}
				access={{ users: [], groups: [] }}
				gesUrl="https://ges.example"
				isCheckNotificationsEnabledPending
				isCloud={false}
				isNotificationsEnabled={null}
				organizationMembers={[{ email: "ivan@example.com", type: "user", aiAgentAccess: false }]}
			/>,
		);
		addGesDraft();
		const button = screen.getByRole("button", { name: /^Loading/ });

		expect(button).toHaveProperty("disabled", true);
		expect(button.querySelector(".animate-spin")).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Send invitation" })).toBeNull();
		expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
	});

	it("uses Save without an error when the GES database status check is inconclusive", () => {
		render(
			<SharePopoverContent
				{...props}
				access={{ users: [], groups: [] }}
				gesUrl="https://ges.example"
				isCloud={false}
				isNotificationsEnabled={null}
				organizationMembers={[{ email: "ivan@example.com", type: "user", aiAgentAccess: false }]}
			/>,
		);
		addGesDraft();

		expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
		expect(screen.queryByRole("button", { name: /^Loading/ })).toBeNull();
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("uses Save instead of Send invitation when the GES database is disconnected", () => {
		render(
			<SharePopoverContent
				{...props}
				access={{ users: [], groups: [] }}
				isCloud={false}
				isNotificationsEnabled={false}
				organizationMembers={[{ email: "ivan@example.com", type: "user", aiAgentAccess: false }]}
			/>,
		);
		const input = screen.getByPlaceholderText("Group, user or email");
		fireEvent.change(input, { target: { value: "ivan@example.com" } });
		fireEvent.keyDown(input, { key: "Enter" });

		expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Send invitation" })).toBeNull();
	});

	it("uses save-only text when closing with drafts and the GES database is disconnected", () => {
		const saveOnlyProps = {
			...props,
			access: { users: [], groups: [] },
			isCloud: false,
			isNotificationsEnabled: false,
			organizationMembers: [{ email: "ivan@example.com", type: "user" as const, aiAgentAccess: false }],
		};
		const { rerender } = render(<SharePopoverContent {...saveOnlyProps} />);
		addGesDraft();
		rerender(<SharePopoverContent {...saveOnlyProps} isCloseRequested />);

		expect(screen.getByText("Changes not saved")).toBeTruthy();
		expect(screen.getByText(/You added 1 user but did not save the changes/)).toBeTruthy();
		expect(screen.getByRole("button", { name: "Don't save" })).toBeTruthy();
		expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
	});

	it("stores an invited person as an email and a role only", async () => {
		const onAccessChange = jest.fn().mockResolvedValue(undefined);
		const existing = { value: "reader@example.com", role: "reader" as const, props: { branches: ["review"] } };
		render(
			<SharePopoverContent
				{...props}
				access={{ users: [existing], groups: [{ id: "team", role: "editor", source: GroupSource.GX_GROUPS }] }}
				currentUserEmail="owner@example.com"
				isCloud={false}
				onAccessChange={onAccessChange}
				organizationMembers={[
					{ email: "ivan.petrov@example.com", name: "Ivan Petrov", type: "user", aiAgentAccess: false },
				]}
			/>,
		);
		const input = screen.getByPlaceholderText("Group, user or email");
		fireEvent.change(input, { target: { value: "ivan.petrov@example.com" } });
		fireEvent.keyDown(input, { key: "Enter" });
		fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));
		await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
		expect(sentAccess(onAccessChange)).toStrictEqual({
			users: [existing, { value: "ivan.petrov@example.com", role: "reader" }],
			groups: [{ id: "team", role: "editor", source: GroupSource.GX_GROUPS }],
			ssoGroups: [],
			externalUsers: [],
		});
	});
});

describe("Catalog share tab of a person whose access is not loaded", () => {
	it.each([false, true])("shows the catalog link instead of an access list (Cloud: %s)", (isCloud) => {
		render(<SharePopoverContent {...props} canEditAccess={false} canLoadAccess={false} isCloud={isCloud} />);
		expect(screen.getByRole("button", { name: "Catalog link card" })).toBeTruthy();
		expect(screen.queryByText(/users with access/i)).toBeNull();
	});
});

describe("Groups, users and external readers of a GES catalog", () => {
	const team = { id: "team", role: "editor" as const, source: GroupSource.GX_GROUPS };
	const guest = { value: "guest@partner.com", role: "reader" as const };
	const access = {
		users: [{ value: "person@example.com", role: "reader" as const }],
		groups: [team],
		externalUsers: [guest],
	};
	const gesProps = {
		...props,
		access,
		currentUserEmail: "owner@example.com",
		enterpriseGroups: {
			team: { name: "Team", members: [] },
			writers: { name: "Writers", members: [] },
			old: { name: "Old", members: [], archived: true },
		},
		isCloud: false,
	};
	const search = (value: string) => {
		const input = screen.getByPlaceholderText("Group, user or email");
		fireEvent.change(input, { target: { value } });
		return input;
	};
	const chooseRole = async (combobox: string, role: string) => {
		fireEvent.keyDown(screen.getByRole("combobox", { name: combobox }), { key: "Enter" });
		await waitFor(() => expect(screen.getByRole("listbox")).toBeTruthy());
		fireEvent.click(screen.getByRole("option", { name: new RegExp(`^${role}`) }));
	};
	const isBefore = (first: Element, second: Element) =>
		Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
	let scrollIntoView: typeof Element.prototype.scrollIntoView;

	beforeEach(() => {
		scrollIntoView = Element.prototype.scrollIntoView;
		Element.prototype.scrollIntoView = jest.fn();
	});

	afterEach(() => {
		Element.prototype.scrollIntoView = scrollIntoView;
	});

	it("lists groups, then users, then external readers in one list", () => {
		render(<SharePopoverContent {...gesProps} />);
		const groups = screen.getByText("Groups with access");
		const users = screen.getByText("Users with access");
		const guests = screen.getByText("External readers with access");
		expect(isBefore(groups, users)).toBe(true);
		expect(isBefore(users, guests)).toBe(true);
		expect(isBefore(guests, screen.getByText("guest@partner.com"))).toBe(true);
		expect(screen.queryByRole("tab", { name: "Groups" })).toBeNull();
	});

	it("leaves out the header of an empty section", () => {
		render(<SharePopoverContent {...gesProps} access={{ ...access, groups: [], externalUsers: [] }} />);
		expect(screen.getByText("Users with access")).toBeTruthy();
		expect(screen.queryByText(/Groups with access/)).toBeNull();
		expect(screen.queryByText(/External readers with access/)).toBeNull();
	});

	it("leaves out the users header when nobody has access as a person", () => {
		render(<SharePopoverContent {...gesProps} access={{ ...access, users: [] }} />);
		expect(screen.getByText("Groups with access")).toBeTruthy();
		expect(screen.queryByText(/Users with access/)).toBeNull();
	});

	it("counts the rows of a section in its header and collapses the section by it", () => {
		render(
			<SharePopoverContent
				{...gesProps}
				access={{ ...access, users: [...access.users, { value: "second@example.com", role: "reader" }] }}
			/>,
		);
		const users = screen.getByRole("button", { name: /^Users with access/ });
		expect(within(users).getByText("2")).toBeTruthy();
		expect(users.getAttribute("aria-expanded")).toBe("true");

		fireEvent.click(users);
		expect(users.getAttribute("aria-expanded")).toBe("false");
		expect(screen.queryByText("person@example.com")).toBeNull();
		expect(screen.getByText("guest@partner.com")).toBeTruthy();

		fireEvent.click(users);
		expect(screen.getByText("person@example.com")).toBeTruthy();
	});

	it("adds a workspace group with the chosen role and saves only its id, role and source", async () => {
		const onAccessChange = jest.fn().mockResolvedValue(undefined);
		render(<SharePopoverContent {...gesProps} onAccessChange={onAccessChange} />);
		await chooseRole("Role of invited people", "Editor");
		search("writ");
		fireEvent.click(screen.getByRole("button", { name: /Writers/ }));
		expect(screen.getAllByText("Not sent")).toHaveLength(1);
		fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));
		await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
		expect(sentAccess(onAccessChange)).toStrictEqual({
			...access,
			groups: [team, { id: "writers", role: "editor", source: GroupSource.GX_GROUPS }],
			ssoGroups: [],
		});
	});

	it("adds a group named exactly on Enter", async () => {
		const onAccessChange = jest.fn().mockResolvedValue(undefined);
		render(<SharePopoverContent {...gesProps} onAccessChange={onAccessChange} />);
		fireEvent.keyDown(search("writers"), { key: "Enter" });
		fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));
		await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
		expect(onAccessChange.mock.calls[0][0].groups).toEqual([
			team,
			{ id: "writers", role: "reader", source: GroupSource.GX_GROUPS },
		]);
		expect(onAccessChange.mock.calls[0][3]).toBeUndefined();
		expect(onAccessChange.mock.calls[0][4]).toBe(false);
	});

	it.each([
		["a name the workspace does not know", "Designers"],
		["an archived group's name", "Old"],
	])("offers no group to create for %s", (_, query) => {
		render(<SharePopoverContent {...gesProps} />);
		fireEvent.keyDown(search(query), { key: "Enter" });
		expect(screen.queryByRole("button", { name: /Add group/ })).toBeNull();
		expect(screen.queryByText("Not sent", { exact: true })).toBeNull();
		expect(screen.getByText(/No one was found/)).toBeTruthy();
	});

	it("finds SSO groups and saves them as SSO groups", async () => {
		const onAccessChange = jest.fn().mockResolvedValue(undefined);
		const searchEnterpriseGroups = jest.fn().mockResolvedValue([{ id: "cn=devs", name: "Developers" }]);
		render(
			<SharePopoverContent
				{...gesProps}
				onAccessChange={onAccessChange}
				searchEnterpriseGroups={searchEnterpriseGroups}
			/>,
		);
		search("dev");
		fireEvent.click(await screen.findByRole("button", { name: /Developers/ }));
		fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));
		await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
		expect(searchEnterpriseGroups).toHaveBeenCalledWith("dev");
		expect(onAccessChange.mock.calls[0][0].ssoGroups).toEqual([
			{ id: "cn=devs", role: "reader", source: GroupSource.SSO_GROUPS },
		]);
	});

	it("notifies a person when their assigned role is removed", async () => {
		const onAccessChange = jest.fn().mockResolvedValue(undefined);
		render(<SharePopoverContent {...gesProps} onAccessChange={onAccessChange} />);
		await chooseRole("Role of person@example.com", "Remove access");
		await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
		expect(onAccessChange.mock.calls[0][3]).toEqual({ eventId: expect.any(String) });
	});

	it("removes a group's access at once", async () => {
		const onAccessChange = jest.fn().mockResolvedValue(undefined);
		render(<SharePopoverContent {...gesProps} onAccessChange={onAccessChange} />);
		await chooseRole("Role of Team", "Remove access");
		await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
		expect(onAccessChange.mock.calls[0][3]).toEqual({ eventId: expect.any(String) });
		expect(sentAccess(onAccessChange)).toStrictEqual({ ...access, groups: [], ssoGroups: [] });
	});

	it("adds an external reader known from another catalog and one by a new email, as readers", async () => {
		const onAccessChange = jest.fn().mockResolvedValue(undefined);
		const loadConfigurableResources = jest.fn().mockResolvedValue([
			{
				id: "other",
				mainBranch: "master",
				mainBranchProtected: false,
				access: { users: [], groups: [], externalUsers: [{ value: "known@partner.com", role: "reader" }] },
			},
		]);
		render(
			<SharePopoverContent
				{...gesProps}
				loadConfigurableResources={loadConfigurableResources}
				onAccessChange={onAccessChange}
			/>,
		);
		await chooseRole("Role of invited people", "Editor");
		search("known");
		fireEvent.click(await screen.findByRole("button", { name: /known@partner\.com/ }));
		const input = search("new@client.com");
		expect(screen.getByRole("button", { name: /new@client\.com.*Add external reader/ })).toBeTruthy();
		fireEvent.keyDown(input, { key: "Enter" });
		fireEvent.click(screen.getByRole("button", { name: "Send invitations" }));
		await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
		expect(loadConfigurableResources).toHaveBeenCalledTimes(1);
		expect(onAccessChange.mock.calls[0][0].externalUsers).toEqual([
			guest,
			{ value: "known@partner.com", role: "reader" },
			{ value: "new@client.com", role: "reader" },
		]);
	});

	it("scrolls the access list container to an added external reader, user, or group", () => {
		const originalScrollTo = Element.prototype.scrollTo;
		const scrollTo = jest.fn();
		Element.prototype.scrollTo = scrollTo;
		const rectSpy = jest.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
			this: HTMLElement,
		) {
			const tops: Record<string, number> = {
				"guest:new@client.com": 420,
				"user:colleague@example.com": 240,
				"group:gx_groups:writers": 60,
			};
			const top = this.dataset.accessRow ? (tops[this.dataset.accessRow] ?? 0) : 0;
			return { top, height: 40, bottom: top + 40, left: 0, right: 0, width: 0, x: 0, y: top, toJSON: () => ({}) };
		});
		try {
			render(
				<SharePopoverContent
					{...gesProps}
					organizationMembers={[{ email: "colleague@example.com", type: "user", aiAgentAccess: false }]}
				/>,
			);
			const container = screen.getByText("Groups with access").closest(".overflow-auto") as HTMLElement;
			Object.defineProperty(container, "clientHeight", { configurable: true, value: 288 });

			search("new@client.com");
			fireEvent.click(screen.getByRole("button", { name: /new@client\.com/ }));
			expect(scrollTo).toHaveBeenCalledTimes(1);
			expect(scrollTo.mock.instances[0]).toBe(container);
			expect(scrollTo).toHaveBeenLastCalledWith({ top: 420 - (288 - 40) / 2, behavior: "smooth" });

			search("colleague@example.com");
			fireEvent.click(screen.getByRole("button", { name: /colleague@example\.com/ }));
			expect(scrollTo).toHaveBeenCalledTimes(2);
			expect(scrollTo).toHaveBeenLastCalledWith({ top: 240 - (288 - 40) / 2, behavior: "smooth" });

			search("writers");
			fireEvent.click(screen.getByRole("button", { name: /Writers/ }));
			expect(scrollTo).toHaveBeenCalledTimes(3);
			expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: "smooth" });
		} finally {
			rectSpy.mockRestore();
			Element.prototype.scrollTo = originalScrollTo;
		}
	});

	it("offers a person of the organization as a user, not as an external reader", () => {
		render(
			<SharePopoverContent
				{...gesProps}
				organizationMembers={[{ email: "colleague@example.com", type: "user", aiAgentAccess: false }]}
			/>,
		);
		search("colleague@example.com");
		expect(screen.getByText("Users in the organization")).toBeTruthy();
		expect(screen.queryByRole("button", { name: /Add external reader/ })).toBeNull();
	});

	it("waits for the user directory before Enter adds an email, and adds an employee found there as a user", async () => {
		let answer: (members: Array<{ email: string; name: string }>) => void = () => undefined;
		const searchOrganizationMembers = jest.fn(
			() =>
				new Promise<Array<{ email: string; name: string }>>((resolve) => {
					answer = resolve;
				}),
		);
		const onAccessChange = jest.fn().mockResolvedValue(undefined);
		render(
			<SharePopoverContent
				{...gesProps}
				onAccessChange={onAccessChange}
				searchOrganizationMembers={searchOrganizationMembers}
			/>,
		);
		const input = search("ivan@corp.ru");
		expect(screen.getByRole("status").textContent).toBe("Loading...");
		expect(screen.queryByRole("button", { name: /Add external reader/ })).toBeNull();
		fireEvent.keyDown(input, { key: "Enter" });
		expect(screen.queryByText("Not sent", { exact: true })).toBeNull();

		await waitFor(() => expect(searchOrganizationMembers).toHaveBeenCalledWith("ivan@corp.ru"));
		await act(async () => answer([{ email: "ivan@corp.ru", name: "Ivan" }]));
		expect(screen.queryByRole("status")).toBeNull();
		expect(screen.queryByRole("button", { name: /Add external reader/ })).toBeNull();
		fireEvent.keyDown(input, { key: "Enter" });
		fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));
		await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
		expect(onAccessChange.mock.calls[0][0].users).toContainEqual(
			expect.objectContaining({ value: "ivan@corp.ru" }),
		);
		expect(onAccessChange.mock.calls[0][0].externalUsers).toEqual([guest]);
	});

	it("offers no new external reader while the user directory cannot be searched", async () => {
		const searchOrganizationMembers = jest.fn().mockRejectedValue(new Error("unavailable"));
		render(<SharePopoverContent {...gesProps} searchOrganizationMembers={searchOrganizationMembers} />);
		const input = search("new@client.com");
		expect(await screen.findByRole("alert")).toBeTruthy();
		expect(screen.queryByRole("button", { name: /Add external reader/ })).toBeNull();
		fireEvent.keyDown(input, { key: "Enter" });
		expect(screen.queryByText("Not sent", { exact: true })).toBeNull();
	});

	it("removes an external reader at once", async () => {
		const onAccessChange = jest.fn().mockResolvedValue(undefined);
		render(<SharePopoverContent {...gesProps} onAccessChange={onAccessChange} />);
		await chooseRole("Role of guest@partner.com", "Remove access");
		await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
		expect(onAccessChange.mock.calls[0][3]).toEqual({ eventId: expect.any(String) });
		expect(sentAccess(onAccessChange)).toStrictEqual({ ...access, externalUsers: [], ssoGroups: [] });
	});

	it("finds a group with access under its own heading in the search and saves its new role there", async () => {
		const onAccessChange = jest.fn().mockResolvedValue(undefined);
		render(<SharePopoverContent {...gesProps} onAccessChange={onAccessChange} />);
		search("tea");
		expect(screen.getByRole("button", { name: /^Groups among participants/ })).toBeTruthy();
		expect(screen.queryByText(/No one was found/)).toBeNull();

		await chooseRole("Role of Team", "Reader");
		await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
		expect(sentAccess(onAccessChange)).toStrictEqual({
			...access,
			groups: [{ ...team, role: "reader" }],
			ssoGroups: [],
		});
	});

	it("counts the rows of a search block in its header and collapses the block by it", () => {
		render(<SharePopoverContent {...gesProps} />);
		search("tea");
		const groups = screen.getByRole("button", { name: /^Groups among participants/ });
		expect(within(groups).getByText("1")).toBeTruthy();

		fireEvent.click(groups);
		expect(groups.getAttribute("aria-expanded")).toBe("false");
		expect(screen.queryByRole("combobox", { name: "Role of Team" })).toBeNull();
	});

	it("does not draft a group with access again when Enter names it", () => {
		render(<SharePopoverContent {...gesProps} />);
		fireEvent.keyDown(search("Team"), { key: "Enter" });
		expect(screen.queryByText("Not sent", { exact: true })).toBeNull();
		expect(screen.getByRole("button", { name: /^Groups among participants/ })).toBeTruthy();
	});

	it("finds an external reader with access under its own heading in the search and removes it there", async () => {
		const onAccessChange = jest.fn().mockResolvedValue(undefined);
		render(<SharePopoverContent {...gesProps} onAccessChange={onAccessChange} />);
		search("partner");
		expect(screen.getByRole("button", { name: /^External readers among participants/ })).toBeTruthy();
		expect(screen.queryByRole("button", { name: /guest@partner\.com/ })).toBeNull();

		await chooseRole("Role of guest@partner.com", "Remove access");
		await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
		expect(sentAccess(onAccessChange)).toStrictEqual({ ...access, externalUsers: [], ssoGroups: [] });
	});

	it("asks about unsent group drafts before closing", () => {
		const onUnsentInvitationsChange = jest.fn();
		render(<SharePopoverContent {...gesProps} onUnsentInvitationsChange={onUnsentInvitationsChange} />);
		search("writers");
		fireEvent.click(screen.getByRole("button", { name: /Writers/ }));
		expect(onUnsentInvitationsChange).toHaveBeenLastCalledWith(true);
	});

	describe("one role chosen in the field for different kinds of access", () => {
		const newcomer = { email: "newcomer@example.com", type: "user" as const, aiAgentAccess: false };

		it("gives a group the chosen Editor role and makes a person without a license and a new guest readers", async () => {
			const onAccessChange = jest.fn().mockResolvedValue(undefined);
			render(
				<SharePopoverContent {...gesProps} onAccessChange={onAccessChange} organizationMembers={[newcomer]} />,
			);
			fireEvent.keyDown(screen.getByRole("combobox", { name: "Role of invited people" }), { key: "Enter" });
			await waitFor(() => expect(screen.getByRole("listbox")).toBeTruthy());
			const editor = screen.getByRole("option", { name: /^Editor/ });
			expect(editor.textContent).toContain("Only users with an editor license become editors");
			fireEvent.click(editor);

			search("writ");
			fireEvent.click(screen.getByRole("button", { name: /Writers/ }));
			search(newcomer.email);
			fireEvent.click(screen.getByRole("button", { name: /newcomer@example\.com/ }));
			fireEvent.keyDown(search("new@client.com"), { key: "Enter" });
			fireEvent.click(screen.getByRole("button", { name: "Send invitations" }));

			await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
			const sent = sentAccess(onAccessChange);
			expect(sent.groups).toEqual([team, { id: "writers", role: "editor", source: GroupSource.GX_GROUPS }]);
			expect(sent.users).toEqual([...access.users, { value: newcomer.email, role: "reader" }]);
			expect(sent.externalUsers).toEqual([guest, { value: "new@client.com", role: "reader" }]);
		});

		it("sends a group, a person and an external reader drafted together in one save", async () => {
			const onAccessChange = jest.fn().mockResolvedValue(undefined);
			render(
				<SharePopoverContent {...gesProps} onAccessChange={onAccessChange} organizationMembers={[newcomer]} />,
			);
			fireEvent.keyDown(search("writers"), { key: "Enter" });
			fireEvent.keyDown(search(newcomer.email), { key: "Enter" });
			fireEvent.keyDown(search("new@client.com"), { key: "Enter" });
			expect(screen.getAllByText("Not sent")).toHaveLength(3);

			fireEvent.click(screen.getByRole("button", { name: "Send invitations" }));
			await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
			expect(onAccessChange.mock.calls[0][3]).toEqual({ eventId: expect.any(String) });
			expect(sentAccess(onAccessChange)).toStrictEqual({
				users: [...access.users, { value: newcomer.email, role: "reader" }],
				groups: [team, { id: "writers", role: "reader", source: GroupSource.GX_GROUPS }],
				ssoGroups: [],
				externalUsers: [guest, { value: "new@client.com", role: "reader" }],
			});
			await waitFor(() => expect(screen.queryByText("Not sent")).toBeNull());
		});

		it("starts a new send after editing groups or their role with the same addressee", async () => {
			mockToast.mockClear();
			const onAccessChange = jest.fn().mockRejectedValue(new Error("Connection lost"));
			render(<SharePopoverContent {...gesProps} onAccessChange={onAccessChange} />);
			const send = async (number: number) => {
				fireEvent.click(screen.getByRole("button", { name: /^Send invitation/ }));
				await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(number));
				return onAccessChange.mock.calls[number - 1][3];
			};
			fireEvent.keyDown(search("new@client.com"), { key: "Enter" });
			const first = await send(1);
			fireEvent.keyDown(search("writers"), { key: "Enter" });
			const withGroup = await send(2);
			await chooseRole("Role of Writers", "Editor");
			const withRole = await send(3);
			expect(new Set([first.eventId, withGroup.eventId, withRole.eventId]).size).toBe(3);
		});

		it("omits shareNotification when GES notifications are disabled", async () => {
			const onAccessChange = jest.fn().mockResolvedValue(undefined);
			render(
				<SharePopoverContent {...gesProps} isNotificationsEnabled={false} onAccessChange={onAccessChange} />,
			);
			fireEvent.keyDown(search("new@client.com"), { key: "Enter" });
			fireEvent.click(screen.getByRole("button", { name: "Save" }));
			await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
			expect(onAccessChange.mock.calls[0][3]).toBeUndefined();
		});

		it("starts a fresh eventId without retry after a definitive 409 conflict refusal", async () => {
			mockToast.mockClear();
			const onAccessChange = jest
				.fn()
				.mockRejectedValueOnce(new GesError("catalog-access-conflict"))
				.mockResolvedValueOnce(undefined);
			render(<SharePopoverContent {...gesProps} onAccessChange={onAccessChange} />);
			fireEvent.keyDown(search("new@client.com"), { key: "Enter" });
			const invite = () => fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));
			invite();
			await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
			invite();
			await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(2));
			expect(onAccessChange.mock.calls[1][3].eventId).not.toBe(onAccessChange.mock.calls[0][3].eventId);
			expect(onAccessChange.mock.calls[1][3].retry).toBeUndefined();
		});

		it("reuses the notification event on a retry and starts a new one for a later share", async () => {
			mockToast.mockClear();
			const onAccessChange = jest
				.fn()
				.mockRejectedValueOnce(new Error("Connection lost"))
				.mockResolvedValue(undefined);
			render(<SharePopoverContent {...gesProps} onAccessChange={onAccessChange} />);
			const invite = () => fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));
			fireEvent.keyDown(search("new@client.com"), { key: "Enter" });
			invite();
			await waitFor(() =>
				expect(mockToast).toHaveBeenCalledWith("Failed to save access changes.", expect.anything()),
			);
			invite();
			await waitFor(() => expect(screen.queryByText("Not sent")).toBeNull());
			fireEvent.keyDown(search("other@client.com"), { key: "Enter" });
			invite();
			await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(3));
			const [first, retry, later] = onAccessChange.mock.calls.map((call) => call[3]);
			expect(retry).toEqual({ ...first, retry: true });
			expect(later.eventId).not.toBe(first.eventId);
		});
	});

	it("keeps the reviewers' branches and the disabled entries it does not show when a role changes", async () => {
		const onAccessChange = jest.fn().mockResolvedValue(undefined);
		const reviewer = { value: "reviewer@example.com", role: "reviewer" as const, props: { branches: ["review"] } };
		const leftUser = { value: "left@example.com", role: "editor" as const, disabled: true };
		const oldTeam = { id: "old-team", role: "reader" as const, source: GroupSource.GX_GROUPS, disabled: true };
		const withHidden = {
			...access,
			users: [...access.users, reviewer, leftUser],
			groups: [team, oldTeam],
			externalUsers: [guest, { value: "gone@partner.com", role: "reader" as const, disabled: true }],
		};
		render(<SharePopoverContent {...gesProps} access={withHidden} onAccessChange={onAccessChange} />);
		expect(screen.queryByText("left@example.com")).toBeNull();
		await chooseRole("Role of Team", "Reader");
		await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
		expect(sentAccess(onAccessChange)).toStrictEqual({
			...withHidden,
			groups: [{ ...team, role: "reader" }, oldTeam],
			ssoGroups: [],
		});
	});

	it("saves a group's new role at once", async () => {
		const onAccessChange = jest.fn().mockResolvedValue(undefined);
		render(<SharePopoverContent {...gesProps} onAccessChange={onAccessChange} />);
		await chooseRole("Role of Team", "Reader");
		await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
		expect(onAccessChange.mock.calls[0][3]).toEqual({ eventId: expect.any(String) });
		expect(sentAccess(onAccessChange)).toStrictEqual({
			...access,
			groups: [{ ...team, role: "reader" }],
			ssoGroups: [],
		});
	});

	describe("an SSO group with access", () => {
		const developers = {
			id: "cn=devs",
			name: "Developers",
			role: "reader" as const,
			source: GroupSource.SSO_GROUPS,
		};
		const ssoAccess = { ...access, ssoGroups: [developers] };
		const roleOf = (groups: Array<{ id: string; role: string }>) => groups.map(({ id, role }) => ({ id, role }));

		it("saves its new role to the SSO groups, leaving the workspace groups alone", async () => {
			const onAccessChange = jest.fn().mockResolvedValue(undefined);
			render(<SharePopoverContent {...gesProps} access={ssoAccess} onAccessChange={onAccessChange} />);
			await chooseRole("Role of Developers", "Editor");
			await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
			const sent = sentAccess(onAccessChange);
			expect(roleOf(sent.ssoGroups)).toEqual([{ id: "cn=devs", role: "editor" }]);
			expect(sent.ssoGroups[0].name).toBe("Developers");
			expect(sent.groups).toEqual([team]);
		});

		it("removes it from the SSO groups, leaving the workspace groups alone", async () => {
			const onAccessChange = jest.fn().mockResolvedValue(undefined);
			render(<SharePopoverContent {...gesProps} access={ssoAccess} onAccessChange={onAccessChange} />);
			await chooseRole("Role of Developers", "Remove access");
			await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
			const sent = sentAccess(onAccessChange);
			expect(sent.ssoGroups).toEqual([]);
			expect(sent.groups).toEqual([team]);
		});
	});

	it("reports a failed role change and keeps the role the row had", async () => {
		mockToast.mockClear();
		const onAccessChange = jest.fn().mockRejectedValue(new Error("Internal server error"));
		render(<SharePopoverContent {...gesProps} onAccessChange={onAccessChange} />);
		await chooseRole("Role of Team", "Reader");
		await waitFor(() =>
			expect(mockToast).toHaveBeenCalledWith("Failed to save access changes.", expect.anything()),
		);
		await waitFor(() =>
			expect(screen.getByRole("combobox", { name: "Role of Team" }).hasAttribute("disabled")).toBe(false),
		);
		expect(screen.getByRole("combobox", { name: "Role of Team" }).textContent).toBe("Editor");
	});

	it("still adds a new external reader by email when the other catalogs' access fails to load", async () => {
		const onAccessChange = jest.fn().mockResolvedValue(undefined);
		const loadConfigurableResources = jest.fn().mockRejectedValue(new Error("unavailable"));
		render(
			<SharePopoverContent
				{...gesProps}
				loadConfigurableResources={loadConfigurableResources}
				onAccessChange={onAccessChange}
			/>,
		);
		await waitFor(() => expect(loadConfigurableResources).toHaveBeenCalledTimes(1));
		search("partner");
		expect(screen.queryByRole("button", { name: /@partner/ })).toBeNull();
		search("writ");
		expect(screen.getByRole("button", { name: /Writers/ })).toBeTruthy();
		const input = search("new@client.com");
		expect(screen.getByRole("button", { name: /new@client\.com.*Add external reader/ })).toBeTruthy();
		fireEvent.keyDown(input, { key: "Enter" });
		fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));
		await waitFor(() => expect(onAccessChange).toHaveBeenCalledTimes(1));
		expect(onAccessChange.mock.calls[0][0].externalUsers).toEqual([
			guest,
			{ value: "new@client.com", role: "reader" },
		]);
	});

	it("shows neither groups nor external readers in GES Cloud", () => {
		render(<SharePopoverContent {...gesProps} isCloud />);
		expect(screen.queryByText(/Groups with access/)).toBeNull();
		expect(screen.queryByText(/External readers with access/)).toBeNull();
	});
});

describe("web hosting tab", () => {
	const currentOrganization = (canEdit: boolean) => [
		{ type: "organization", organizationInfo: { current: true, canEdit } },
	];
	const webTab = () => screen.queryByRole("radio", { name: "Web hosting" });

	afterEach(() => {
		mockOrganizations = [];
	});

	it("is there for an owner or admin of the current Cloud organization", () => {
		mockOrganizations = currentOrganization(true);
		render(<WithPreferences />);

		fireEvent.click(webTab());

		expect(screen.getByTestId("web-publish")).toBeTruthy();
	});

	it("is not there for a member, outside Cloud or for an unpublished catalog", () => {
		mockOrganizations = currentOrganization(false);
		const { rerender } = render(<SharePopoverContent {...props} />);
		expect(webTab()).toBeNull();

		mockOrganizations = currentOrganization(true);
		rerender(<SharePopoverContent {...props} isCloud={false} />);
		expect(webTab()).toBeNull();

		rerender(<SharePopoverContent {...props} isUnpublished />);
		expect(webTab()).toBeNull();
	});

	it("opens sharing when the remembered tab is web hosting the user can no longer use", () => {
		render(<SharePopoverContent {...props} preferences={{ ...props.preferences, tab: "web" }} />);

		expect(screen.queryByTestId("web-publish")).toBeNull();
		expect(screen.getByRole("tablist", { name: "What to share" })).toBeTruthy();
	});
});

describe("a copy of a GES Cloud site", () => {
	afterEach(() => {
		mockStaticSiteCopyUrl = null;
	});

	it("is offered to a reader of the site under the link", () => {
		mockStaticSiteCopyUrl = "https://app.gramax.test/?copySite=site-1";
		render(<SharePopoverContent {...props} canEditAccess={false} canLoadAccess={false} isCloud={false} />);

		const link = screen.getByRole("link", { name: /Download to your organization/ });
		expect(link.getAttribute("href")).toBe("https://app.gramax.test/?copySite=site-1");
		expect(link.getAttribute("target")).toBe("_blank");
	});

	it("is not offered where the page was not built as a GES Cloud site", () => {
		render(<SharePopoverContent {...props} canEditAccess={false} canLoadAccess={false} isCloud={false} />);

		expect(screen.queryByRole("link", { name: /Download to your organization/ })).toBeNull();
	});
});
