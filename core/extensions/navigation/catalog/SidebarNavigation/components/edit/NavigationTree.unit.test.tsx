import { render } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { NavigationTree } from "./NavigationTree";

const mockTreeState = {
	draggedIds: ["removed.md"],
	flatIndex: {},
	rootIds: [],
	setCatalogBehavior: jest.fn(),
	setDragLocked: jest.fn(),
	setGrouped: jest.fn(),
	setMultiSelectEnabled: jest.fn(),
	setNavItems: jest.fn(),
	setOnDrop: jest.fn(),
	setOnToggle: jest.fn(),
};

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: jest.fn() }) }));
jest.mock("@core/SitePresenter/NavTreeStateManager", () => ({
	useNavTreePersistence: (_catalogName: string, items: unknown[]) => ({
		effectiveItems: items,
		reconcileDrop: jest.fn(),
		toggle: jest.fn(),
	}),
}));
jest.mock("@core-ui/ContextServices/ArticleProps", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { value: { ref: { path: "article.md" } } },
}));
jest.mock("@core-ui/ContextServices/ModalToOpenService/ModalToOpenService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { resetValue: jest.fn(), setValue: jest.fn() },
}));
jest.mock("@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { MultilangActionConfirm: "multilang-action-confirm" },
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { value: { conf: { isReadOnly: false }, language: { content: "" } } },
}));
jest.mock("@core-ui/hooks/useApi", () => ({ useDeferApi: () => ({ call: jest.fn() }) }));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: unknown) => unknown) =>
		selector({ data: { behavior: {}, name: "catalog", supportedLanguages: [] } }),
}));
jest.mock("@dnd-kit/core", () => ({
	...jest.requireActual("@dnd-kit/core"),
	DndContext: ({ children }: { children: ReactNode }) => children,
	DragOverlay: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@ext/catalog/views/logic/hooks/usePutArticleIntoGroup", () => ({
	usePutArticleIntoGroup: () => jest.fn(),
}));
jest.mock("@ext/localization/actions/OtherLanguagesPresentWarning", () => ({
	shouldShowActionWarning: () => false,
}));
jest.mock("@ext/navigation/catalog/SidebarNavigation/hooks/useCreateArticle", () => ({
	useProvideCreateArticle: jest.fn(),
}));
jest.mock("@ext/navigation/catalog/SidebarNavigation/hooks/useGroupedNavigationDnd", () => ({
	useGroupedNavigationDnd: () => ({
		onDragCancel: jest.fn(),
		onDragEnd: jest.fn(),
		onDragMove: jest.fn(),
		onDragStart: jest.fn(),
		sensors: [],
	}),
}));
jest.mock("@ext/navigation/catalog/SidebarNavigation/hooks/useMultiSelectionReset", () => ({
	useMultiSelectionReset: jest.fn(),
}));
jest.mock("@ext/navigation/catalog/SidebarNavigation/hooks/useNavigationDnd", () => ({
	useNavigationDnd: () => ({
		onDragCancel: jest.fn(),
		onDragEnd: jest.fn(),
		onDragMove: jest.fn(),
		onDragStart: jest.fn(),
		sensors: [],
	}),
}));
jest.mock("@ext/navigation/catalog/SidebarNavigation/store/navigationTreeStore", () => ({
	navigationTreeStore: { getState: () => mockTreeState },
	useNavigationTreeStore: (selector: (state: typeof mockTreeState) => unknown) => selector(mockTreeState),
	useNavigationTreeStoreApi: () => ({ getState: () => mockTreeState }),
}));
jest.mock("@ui-kit/Sidebar", () => ({ useSidebar: () => ({ isMobile: false }) }));
jest.mock("../Helpers/VirtualNavigationTree", () => ({ VirtualNavigationTree: () => null }));
jest.mock("../SidebarDragnDrop/NavigationDragPreview", () => ({
	NavigationDragPreview: ({ name }: { name: string }) => require("react").createElement("div", null, name),
}));
jest.mock("../SidebarDragnDrop/NavigationDropMeasurer", () => ({ NavigationDropMeasurer: () => null }));
jest.mock("../SidebarInsertionLine/NavigationAncestorLines", () => ({ NavigationAncestorLines: () => null }));
jest.mock("./AddRootArticleRow", () => ({ AddRootArticleRow: () => null }));

test("keeps rendering when the dragged item disappears from the navigation index", () => {
	expect(() => render(createElement(NavigationTree, { items: [] }))).not.toThrow();
});
