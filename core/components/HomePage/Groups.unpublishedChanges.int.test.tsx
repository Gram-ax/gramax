import type { HomePageBreadcrumb, Section } from "@core/SitePresenter/SitePresenter";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { WorkspaceView } from "@ext/workspace/WorkspaceConfig";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { createElement } from "react";
import Style from "./Cards/model/Style";
import Groups from "./Groups";
import { useHomepageLayoutStore } from "./store/homepageLayoutStore";

let mockFavoriteCatalogLinks: CatalogLink[] = [];
let mockSyncCounts: Record<
	string,
	{ changed: number; push: number; pull: number; hasChanges: boolean; unlisted?: boolean }
> = {};

jest.mock("@components/HomePage/Card", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest's ESM interop flag has this fixed name.
	__esModule: true,
	default: ({ name }: { name: string }) =>
		require("react").createElement("article", { "data-testid": "catalog-card" }, name),
}));

jest.mock("@ext/article/Favorite/components/FavoriteCatalogLinkService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest's ESM interop flag has this fixed name.
	__esModule: true,
	default: {
		get value() {
			return mockFavoriteCatalogLinks;
		},
	},
}));

jest.mock("@core-ui/ContextServices/SyncCount/useSyncCount", () => ({
	useGlobalSyncCount: () => ({
		syncCounts: mockSyncCounts,
		totalPullCount: 0,
		hasAnyChanges: Object.values(mockSyncCounts).some((count) => count.hasChanges),
		hasAnyErrors: false,
		isLoading: false,
		fetchSyncCounts: jest.fn(),
	}),
}));

jest.mock("@core-ui/ApiServices/FetchService", () => ({ fetch: jest.fn() }));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = {
		saveWorkspaceSections: () => "/save-workspace-sections",
		saveEnterpriseWorkspaceSections: () => "/save-enterprise-workspace-sections",
	};
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	value: { conf: { enterprise: {}, enterpriseCloud: {}, isReadOnly: false } },
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	current: () => ({ path: "/workspace", name: "workspace" }),
}));
jest.mock("@ext/localization/locale/translate", () => {
	const t = (key: string) =>
		({
			favorites: "Favorites",
			"unpublished-changes": "Unpublished changes",
			"more-actions": "More actions",
			"section-title": "Section title",
			rename: "Rename",
			"convert-to-folder": "Convert to folder",
			"convert-to-folder-disabled-empty": "Only sections with catalogs can become folders",
			delete: "Delete",
			"uncategorized-title": "Other",
		})[key] ?? key;
	t.pluralize = (_count: number, forms: { one: string; few: string; many: string }) => forms.many;
	return {
		// biome-ignore lint/style/useNamingConvention: Jest's ESM interop flag has this fixed name.
		__esModule: true,
		default: t,
		pluralize: t.pluralize,
	};
});

const catalogLink = (name: string): CatalogLink => ({
	name,
	title: name,
	pathname: `/${name}`,
	logo: "",
	style: Style.blue,
	group: "",
	order: 0,
	description: "",
	status: "ready",
});

const syncCount = (
	overrides: Partial<{ changed: number; push: number; pull: number; hasChanges: boolean; unlisted: boolean }> = {},
) => ({
	changed: 0,
	push: 0,
	pull: 0,
	hasChanges: false,
	...overrides,
});

const rootSection = (): Section => ({
	title: "root",
	href: "/",
	catalogLinks: [catalogLink("uncategorized")],
	sections: {
		docs: {
			title: "Docs",
			href: "/docs",
			view: WorkspaceView.section,
			catalogLinks: [catalogLink("changed"), catalogLink("favorite"), catalogLink("remote-only")],
		},
	},
});

const rootSectionWithFolder = (): Section => ({
	...rootSection(),
	sections: {
		...rootSection().sections,
		guides: {
			title: "Guides",
			href: "/guides",
			view: WorkspaceView.folder,
			catalogLinks: [catalogLink("guide")],
		},
	},
});

const uncategorizedOnlyRootSection = (): Section => ({
	title: "root",
	href: "/",
	catalogLinks: [catalogLink("changed"), catalogLink("remote-only"), catalogLink("uncategorized")],
});

const renderGroups = ({
	editMode = false,
	breadcrumb = [],
	section = rootSection(),
}: {
	editMode?: boolean;
	breadcrumb?: HomePageBreadcrumb[];
	section?: Section;
} = {}) => {
	if (editMode) {
		useHomepageLayoutStore.getState().init(section, section, false, "/workspace");
		useHomepageLayoutStore.getState().beginEdit("global");
	}

	return render(
		createElement(
			TooltipProvider,
			null,
			createElement(Groups, {
				hasPersonalOverride: false,
				rootSections: { global: section, personal: section },
				views: {
					global: { section, breadcrumb, group: undefined },
					personal: { section, breadcrumb, group: undefined },
				},
			}),
		),
	);
};

const groupWithTitle = (title: string) => screen.getByText(title).closest(".flex.flex-col.gap-6") as HTMLElement;
const cardNamesIn = (root: HTMLElement) =>
	within(root)
		.getAllByTestId("catalog-card")
		.map((node) => node.textContent);

const initialState = useHomepageLayoutStore.getState();

beforeEach(() => {
	mockFavoriteCatalogLinks = [catalogLink("favorite")];
	mockSyncCounts = {
		changed: syncCount({ changed: 1, hasChanges: true }),
		favorite: syncCount({ push: 1, hasChanges: true }),
		"remote-only": syncCount({ pull: 1, hasChanges: true }),
		uncategorized: syncCount(),
	};
	useHomepageLayoutStore.setState(initialState, true);
});

describe("home page generated groups integration", () => {
	test("keeps unpublished changes hidden while the section is disabled", async () => {
		renderGroups();
		await waitFor(() => expect(screen.getByText("Favorites")).toBeTruthy());
		expect(screen.queryByText("Unpublished changes")).toBeNull();
		expect(cardNamesIn(groupWithTitle("Docs"))).toEqual(["changed", "favorite", "remote-only"]);
	});

	test("renders favorites above ordinary sections", async () => {
		const { container } = renderGroups();

		await waitFor(() => expect(screen.getByText("Favorites")).toBeTruthy());

		const titles = Array.from(container.querySelectorAll(".font-semibold"))
			.map((node) => node.textContent)
			.filter(Boolean);

		expect(titles).toEqual(["Favorites", "Docs"]);
		expect(cardNamesIn(groupWithTitle("Favorites"))).toEqual(["favorite"]);
		expect(cardNamesIn(groupWithTitle("Docs"))).toEqual(["changed", "favorite", "remote-only"]);
	});

	test("keeps favorites immutable in homepage edit mode", async () => {
		renderGroups({ editMode: true });

		// edit actions arrive with the lazily loaded dnd layer
		await waitFor(() => expect(within(groupWithTitle("Docs")).getByLabelText("More actions")).toBeTruthy());

		expect(within(groupWithTitle("Favorites")).queryByLabelText("More actions")).toBeNull();
	});

	test("separates uncategorized catalogs from favorites", async () => {
		renderGroups({ section: uncategorizedOnlyRootSection() });

		await waitFor(() => expect(screen.getByText("Favorites")).toBeTruthy());

		expect(screen.getByText("Other")).toBeTruthy();
	});

	test("shows no uncategorized divider when the catalogs have nothing above them", async () => {
		mockFavoriteCatalogLinks = [];
		renderGroups({ section: uncategorizedOnlyRootSection() });

		await waitFor(() => expect(screen.getAllByTestId("catalog-card")).toHaveLength(3));

		expect(screen.queryByText("Other")).toBeNull();
	});

	test("hides the generated groups while a folder is previewed in place", async () => {
		renderGroups({ editMode: true, section: rootSectionWithFolder() });

		// in edit mode a folder opens in place, without a route change, once the dnd layer has loaded
		await waitFor(() => expect(within(groupWithTitle("Docs")).getByLabelText("More actions")).toBeTruthy());
		fireEvent.click(screen.getByText("Guides"));

		await waitFor(() => expect(screen.getByText("go-back")).toBeTruthy());
		expect(screen.queryByText("Favorites")).toBeNull();

		fireEvent.click(screen.getByText("go-back"));

		await waitFor(() => expect(screen.getByText("Favorites")).toBeTruthy());
	});

	test("does not render favorites inside a home folder", async () => {
		renderGroups({ breadcrumb: [{ title: "Docs", href: "/docs" }] });

		await waitFor(() => expect(screen.getAllByText("Docs").length).toBeGreaterThan(0));

		expect(screen.queryByText("Favorites")).toBeNull();
	});
});
