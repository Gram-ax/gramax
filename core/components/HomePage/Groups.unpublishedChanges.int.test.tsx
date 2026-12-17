import type { HomePageBreadcrumb, Section } from "@core/SitePresenter/SitePresenter";
import FetchService from "@core-ui/ApiServices/FetchService";
import FavoriteCatalogLinkService from "@ext/article/Favorite/components/FavoriteCatalogLinkService";
import FavoriteService from "@ext/article/Favorite/components/FavoriteService";
import FavoriteProvider from "@ext/article/Favorite/logic/FavoriteProvider";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { WorkspaceView } from "@ext/workspace/WorkspaceConfig";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import Style from "./Cards/model/Style";
import Groups from "./Groups";
import { HomeLayoutEditBarSlotContext } from "./HomeLayoutEditBarSlot";
import { preloadHomeEditors } from "./sections/lazyEditors";
import { useHomepageLayoutStore } from "./store/homepageLayoutStore";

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

jest.mock("./dnd/sensors", () => ({
	...jest.requireActual("./dnd/sensors"),
	cardDropAnimation: null,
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

const InitFavorites = FavoriteService.Init.bind(FavoriteService);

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

	const slot = document.createElement("div");
	const result = render(
		<TooltipProvider>
			<HomeLayoutEditBarSlotContext.Provider value={{ slot, setSlot: () => {} }}>
				<InitFavorites>
					<FavoriteCatalogLinkService.Init value={["changed", "favorite", "remote-only"].map(catalogLink)}>
						<Groups
							hasPersonalOverride={false}
							rootSections={{ global: section, personal: section }}
							views={{
								global: { section, breadcrumb, group: undefined },
								personal: { section, breadcrumb, group: undefined },
							}}
						/>
					</FavoriteCatalogLinkService.Init>
				</InitFavorites>
			</HomeLayoutEditBarSlotContext.Provider>
		</TooltipProvider>,
	);
	result.container.append(slot);
	return result;
};

const groupWithTitle = (title: string) => screen.getByText(title).closest(".flex.flex-col.gap-6") as HTMLElement;
const cardNamesIn = (root: HTMLElement) =>
	within(root)
		.getAllByTestId("catalog-card")
		.map((node) => node.textContent);

const initialState = useHomepageLayoutStore.getState();
const favoriteProvider = new FavoriteProvider("/workspace");

beforeEach(() => {
	favoriteProvider.setFavoriteCatalogNames(["favorite"]);
	jest.clearAllMocks();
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

	test("omits section actions for favorites in homepage edit mode", async () => {
		await preloadHomeEditors();
		renderGroups({ editMode: true });

		// edit actions arrive with the lazily loaded dnd layer
		await waitFor(() => expect(within(groupWithTitle("Docs")).getByLabelText("More actions")).toBeTruthy());

		expect(within(groupWithTitle("Favorites")).queryByLabelText("More actions")).toBeNull();
	});

	test("sorts favorites within their grid and saves the order locally", async () => {
		favoriteProvider.setFavoriteCatalogNames(["favorite", "unavailable", "changed"]);
		await preloadHomeEditors();
		const { unmount } = renderGroups({ editMode: true });

		const group = groupWithTitle("Favorites");
		expect(cardNamesIn(group)).toEqual(["favorite", "changed"]);
		const [first, second] = within(group).getAllByRole("button");
		const grid = first.parentElement!;
		const rect = (left: number, width: number, top = 0) =>
			({ x: left, y: top, left, top, right: left + width, bottom: top + 100, width, height: 100 }) as DOMRect;
		first.getBoundingClientRect = () => rect(0, 100);
		second.getBoundingClientRect = () => rect(110, 100);
		grid.getBoundingClientRect = () => rect(0, 220);
		group.parentElement!.nextElementSibling!.getBoundingClientRect = () => rect(0, 220, 140);
		const pointer = (node: HTMLElement | Document, type: string, x: number, y: number) => {
			const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
			Object.defineProperty(event, "isPrimary", { value: true });
			fireEvent(node, event);
		};
		const startDrag = () => {
			pointer(first, "pointerdown", 50, 50);
			pointer(document, "pointermove", 70, 50);
			pointer(document, "pointermove", 160, 50);
		};

		startDrag();
		expect(group.querySelector(".cursor-not-allowed")).toBeNull();
		pointer(document, "pointermove", 160, 101);
		expect(group.querySelector(".cursor-not-allowed")).toBeNull();
		pointer(document, "pointermove", 160, 139);
		expect(group.querySelector(".cursor-not-allowed")).toBeNull();
		pointer(document, "pointerup", 160, 139);
		expect(cardNamesIn(grid)).toEqual(["favorite", "changed"]);

		startDrag();
		pointer(document, "pointermove", 160, 140);
		expect(group.querySelector(".cursor-not-allowed")).not.toBeNull();
		pointer(document, "pointermove", 160, 139);
		expect(group.querySelector(".cursor-not-allowed")).toBeNull();
		pointer(document, "pointermove", 160, 140);
		pointer(document, "pointerup", 160, 140);
		expect(group.querySelector(".cursor-not-allowed")).toBeNull();
		expect(cardNamesIn(grid)).toEqual(["favorite", "changed"]);
		startDrag();
		pointer(document, "pointermove", 160, 150);
		pointer(document, "pointermove", 160, 50);
		expect(group.querySelector(".cursor-not-allowed")).toBeNull();
		pointer(document, "pointerup", 160, 50);
		expect(cardNamesIn(grid)).toEqual(["changed", "favorite"]);
		expect(favoriteProvider.getFavoriteCatalogNames()).toEqual(["favorite", "unavailable", "changed"]);

		act(() => useHomepageLayoutStore.getState().undo());
		expect(cardNamesIn(grid)).toEqual(["favorite", "changed"]);
		act(() => useHomepageLayoutStore.getState().redo());
		expect(cardNamesIn(grid)).toEqual(["changed", "favorite"]);

		// The pointer sensor briefly suppresses clicks after releasing a dragged card.
		await act(async () => {
			await new Promise<void>((resolve) => setTimeout(resolve, 60));
		});
		fireEvent.click(screen.getByRole("button", { name: "save" }));
		expect(favoriteProvider.getFavoriteCatalogNames()).toEqual(["changed", "unavailable", "favorite"]);
		expect(FetchService.fetch).not.toHaveBeenCalled();
		unmount();
		renderGroups();
		expect(cardNamesIn(groupWithTitle("Favorites"))).toEqual(["changed", "favorite"]);
	});

	test("blocks layout shortcuts and drag activation until a failed save finishes", async () => {
		favoriteProvider.setFavoriteCatalogNames(["favorite", "changed"]);
		let finishSave: () => void = () => {
			throw new Error("Save did not start");
		};
		jest.mocked(FetchService.fetch).mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					finishSave = () => resolve({ ok: false } as never);
				}),
		);
		await preloadHomeEditors();
		renderGroups({ editMode: true });

		const getState = useHomepageLayoutStore.getState;
		act(() => {
			getState().setGroupTitle("docs", "Updated Docs");
			getState().setFavoriteOrder(["changed", "favorite"], ["favorite", "changed"]);
			getState().setGroupTitle(getState().views.global.sections[0].id, "Another title");
			getState().undo();
		});
		const draft = getState().views.global;
		expect(getState().canUndo()).toBe(true);
		expect(getState().canRedo()).toBe(true);
		expect(cardNamesIn(groupWithTitle("Favorites"))).toEqual(["changed", "favorite"]);

		const favorite = within(groupWithTitle("Favorites")).getAllByRole("button")[0];
		const sectionHandle = await screen.findByRole("button", { name: "drag-to-reorder-section" });
		const startKeyDrag = (card: HTMLElement) => fireEvent.keyDown(card, { key: " ", code: "Space" });

		fireEvent.click(screen.getByRole("button", { name: "save" }));
		expect(FetchService.fetch).toHaveBeenCalledTimes(1);
		fireEvent.keyDown(document.body, { key: "z", code: "KeyZ", ctrlKey: true });
		expect(getState().views.global).toBe(draft);
		fireEvent.keyDown(document.body, { key: "y", code: "KeyY", ctrlKey: true });
		expect(getState().views.global).toBe(draft);
		expect(startKeyDrag(favorite)).toBe(true);
		expect(startKeyDrag(sectionHandle)).toBe(true);

		await act(async () => finishSave());
		fireEvent.keyDown(document.body, { key: "z", code: "KeyZ", ctrlKey: true });
		expect(cardNamesIn(groupWithTitle("Favorites"))).toEqual(["favorite", "changed"]);
		fireEvent.keyDown(document.body, { key: "y", code: "KeyY", ctrlKey: true });
		expect(getState().views.global).toBe(draft);
		expect(startKeyDrag(favorite)).toBe(false);
		expect(favorite.getAttribute("aria-pressed")).toBe("true");
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
		fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
	});

	test("separates uncategorized catalogs from favorites", async () => {
		renderGroups({ section: uncategorizedOnlyRootSection() });

		await waitFor(() => expect(screen.getByText("Favorites")).toBeTruthy());

		expect(screen.getByText("Other")).toBeTruthy();
	});

	test("shows no uncategorized divider when the catalogs have nothing above them", async () => {
		favoriteProvider.setFavoriteCatalogNames([]);
		renderGroups({ section: uncategorizedOnlyRootSection() });

		await waitFor(() => expect(screen.getAllByTestId("catalog-card")).toHaveLength(3));

		expect(screen.queryByText("Other")).toBeNull();
	});

	test("hides the generated groups while a folder is previewed in place", async () => {
		await preloadHomeEditors();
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
