/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */

const mockPlatform = { isDocportal: false };
const mockConf: { isReadOnly: boolean; isCatalogReadOnly?: boolean } = { isReadOnly: true };
const mockPermission = { canEditCatalogContent: true };
const mockCatalog: { name: string; repositoryError?: object } = { name: "catalog" };
const mockStorage = { isConnected: true };

jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => mockPlatform }));
jest.mock("@core-ui/hooks/useIsEditorApp", () => ({
	useIsEditorApp: () => !mockPlatform.isDocportal && !mockConf.isReadOnly,
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	__esModule: true,
	default: {
		get value() {
			return { conf: mockConf };
		},
	},
}));

jest.mock("@core-ui/ContextServices/Workspace", () => ({
	__esModule: true,
	default: { current: () => ({ path: "/workspace" }) },
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (select: (state: { data: typeof mockCatalog }) => unknown) => select({ data: mockCatalog }),
}));
jest.mock("@ext/storage/logic/utils/useStorage", () => ({ useIsStorageConnected: () => mockStorage.isConnected }));
jest.mock("@ext/security/logic/Permission/components/PermissionService", () => ({
	__esModule: true,
	default: { useCheckPermission: () => mockPermission.canEditCatalogContent },
}));

const panel = (name: string) => ({ [name]: () => <div>{name}</div> });
jest.mock("@ext/agent/components/panel/AgentChatPanel", () => panel("AgentChatPanel"));
jest.mock("@ext/agent/components/skills/panel/AgentSkillsPanel", () => panel("AgentSkillsPanel"));
jest.mock("@ext/catalog/report/components/CatalogReportPanel", () => panel("CatalogReportPanel"));
jest.mock("@ext/catalog/views/components/CatalogViewPanel", () => panel("CatalogViewPanel"));
jest.mock("@ext/git/actions/Branch/BranchPanel/BranchPanel", () => panel("BranchPanel"));
jest.mock("@ext/git/actions/Revisions/HistoryPanel/HistoryPanel", () => panel("HistoryPanel"));
jest.mock("@ext/git/core/GitMergeRequest/MergeRequestPanel/MergeRequestPanel", () => panel("MergeRequestPanel"));
jest.mock("@ext/git/core/GitMergeRequest/MergeRequestPanel/MergeRequestStateSync", () =>
	panel("MergeRequestStateSync"),
);
jest.mock("@ext/git/core/GitPublish/PublishPanel/PublishPanel", () => panel("PublishPanel"));
jest.mock("@ext/inbox/components/InboxPanel/InboxPanel", () => panel("InboxPanel"));
jest.mock("@ext/markdown/elements/fragment/edit/components/FragmentsPanel/FragmentsPanel", () =>
	panel("FragmentsPanel"),
);
jest.mock("@ext/review/components/ReviewPanel/ReviewPanel", () => panel("ReviewPanel"));
jest.mock("@ext/templates/components/TemplatesPanel/TemplatesPanel", () => panel("TemplatesPanel"));

import { render, screen } from "@testing-library/react";
import { CatalogFloatingPanels } from "./CatalogFloatingPanels";

describe("CatalogFloatingPanels", () => {
	beforeEach(() => {
		mockPlatform.isDocportal = false;
		mockConf.isCatalogReadOnly = undefined;
		mockPermission.canEditCatalogContent = true;
		mockCatalog.repositoryError = undefined;
		mockStorage.isConnected = true;
	});

	// An approver whose role covers only the merge request branch is read-only on the main one: the merge request
	// is tracked from there, so it is known once the approver follows the link to its branch.
	it("tracks the merge request of a catalog open read-only", () => {
		mockConf.isReadOnly = true;
		render(<CatalogFloatingPanels />);

		expect(screen.getByText("MergeRequestStateSync")).toBeTruthy();
		expect(screen.queryByText("MergeRequestPanel")).toBeNull();
	});

	it("tracks it in editor mode too, next to the panel", () => {
		mockConf.isReadOnly = false;
		render(<CatalogFloatingPanels />);

		expect(screen.getByText("MergeRequestStateSync")).toBeTruthy();
		expect(screen.getByText("MergeRequestPanel")).toBeTruthy();
	});

	it("keeps the merge request panel mounted when opening a scoped article diff", () => {
		mockConf.isReadOnly = false;
		const { rerender } = render(<CatalogFloatingPanels />);
		const panel = screen.getByText("MergeRequestPanel");

		mockConf.isReadOnly = true;
		mockConf.isCatalogReadOnly = false;
		rerender(<CatalogFloatingPanels />);

		expect(screen.getByText("MergeRequestPanel")).toBe(panel);
	});

	it("mounts the merge request panel when reloading a scoped article diff", () => {
		mockConf.isReadOnly = true;
		mockConf.isCatalogReadOnly = false;
		render(<CatalogFloatingPanels />);

		expect(screen.getByText("MergeRequestPanel")).toBeTruthy();
	});

	it("keeps the merge request panel hidden when the catalog itself is read-only", () => {
		mockConf.isReadOnly = true;
		mockConf.isCatalogReadOnly = true;
		render(<CatalogFloatingPanels />);

		expect(screen.queryByText("MergeRequestPanel")).toBeNull();
	});

	// A reviewer is read-only on any branch outside their list; the panel is how they reach an allowed one.
	it("shows the branch panel of a catalog open read-only to whoever may edit its content", () => {
		mockConf.isReadOnly = true;
		render(<CatalogFloatingPanels />);

		expect(screen.getByText("BranchPanel")).toBeTruthy();
	});

	it("hides the branch panel from whoever may not edit the content", () => {
		mockConf.isReadOnly = false;
		mockPermission.canEditCatalogContent = false;
		render(<CatalogFloatingPanels />);

		expect(screen.queryByText("BranchPanel")).toBeNull();
	});

	// The panel stays open after leaving a catalog; in a new one without a repository it failed to load the branch.
	it("hides the branch panel of a catalog without storage", () => {
		mockConf.isReadOnly = false;
		mockStorage.isConnected = false;
		render(<CatalogFloatingPanels />);

		expect(screen.queryByText("BranchPanel")).toBeNull();
	});

	it("hides the branch panel of a catalog with a broken repository", () => {
		mockConf.isReadOnly = false;
		mockCatalog.repositoryError = {};
		render(<CatalogFloatingPanels />);

		expect(screen.queryByText("BranchPanel")).toBeNull();
	});

	it("shows the publish panel of a catalog with connected storage", () => {
		mockConf.isReadOnly = false;
		render(<CatalogFloatingPanels />);

		expect(screen.getByText("PublishPanel")).toBeTruthy();
	});

	// The panel stays open after leaving a catalog; in a new one without a repository it requested a diff and got 500.
	it("hides the publish panel of a catalog without storage", () => {
		mockConf.isReadOnly = false;
		mockStorage.isConnected = false;
		render(<CatalogFloatingPanels />);

		expect(screen.queryByText("PublishPanel")).toBeNull();
	});

	it("hides the publish panel of a catalog with a broken repository", () => {
		mockConf.isReadOnly = false;
		mockCatalog.repositoryError = {};
		render(<CatalogFloatingPanels />);

		expect(screen.queryByText("PublishPanel")).toBeNull();
	});

	it("does not track it on DocPortal, which has no merge requests", () => {
		mockPlatform.isDocportal = true;
		render(<CatalogFloatingPanels />);

		expect(screen.queryByText("MergeRequestStateSync")).toBeNull();
	});
});
