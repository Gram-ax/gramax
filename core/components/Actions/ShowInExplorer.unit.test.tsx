// biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers
import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import ShowInExplorer from "./ShowInExplorer";

let mockIsTauri = true;
let mockIsMac = true;
let mockWorkspace: { path: string } | null = { path: "/Users/me/workspace" };
let mockCatalogBasePath = "my-catalog";

const mockShowInFolder = jest.fn();
const mockOpenInDefaultApp = jest.fn();

jest.mock("@app/resolveModule/frontend", () => ({
	__esModule: true,
	default: (name: string) => {
		if (name === "showInFolder") return mockShowInFolder;
		if (name === "openInDefaultApp") return mockOpenInDefaultApp;
		return undefined;
	},
}));

jest.mock("@core-ui/hooks/usePlatform", () => ({
	usePlatform: () => ({ isTauri: mockIsTauri }),
}));

jest.mock("@core-ui/ContextServices/IsMac", () => ({
	__esModule: true,
	default: {
		get value() {
			return mockIsMac;
		},
	},
}));

jest.mock("@core-ui/ContextServices/Workspace", () => ({
	__esModule: true,
	default: {
		current: () => mockWorkspace,
	},
}));

jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (store: { data?: { basePath: string } }) => unknown) =>
		selector({ data: { basePath: mockCatalogBasePath } }),
}));

jest.mock("@ext/localization/locale/translate", () => ({
	__esModule: true,
	default: (key: string) => key,
}));

jest.mock("@ui-kit/Icon", () => ({
	Icon: () => null,
}));

jest.mock("@components/Actions/CatalogItems/Base", () => ({
	__esModule: true,
	default: ({
		renderLabel,
	}: {
		renderLabel: (Component: (props: { onSelect: () => void; children: ReactNode }) => ReactNode) => ReactNode;
	}) =>
		renderLabel(({ onSelect, children }) => (
			<button onClick={onSelect} type="button">
				{children}
			</button>
		)),
}));

const articleItem = (path: string) => ({ ref: { path } }) as ClientArticleProps;

describe("ShowInExplorer", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockIsTauri = true;
		mockIsMac = true;
		mockWorkspace = { path: "/Users/me/workspace" };
		mockCatalogBasePath = "my-catalog";
	});

	test("reveals an article file with showInFolder instead of opening its parent directory", () => {
		render(<ShowInExplorer item={articleItem("my-catalog/docs/guide.md")} />);

		fireEvent.click(screen.getByRole("button", { name: "open-in.finder" }));

		expect(mockShowInFolder).toHaveBeenCalledWith("/Users/me/workspace/my-catalog/docs/guide.md");
		expect(mockOpenInDefaultApp).not.toHaveBeenCalled();
	});

	test("reveals a category _index.md file with showInFolder", () => {
		mockIsMac = false;
		render(<ShowInExplorer item={articleItem("my-catalog/docs/section/_index.md")} />);

		fireEvent.click(screen.getByRole("button", { name: "open-in.explorer" }));

		expect(mockShowInFolder).toHaveBeenCalledWith("/Users/me/workspace/my-catalog/docs/section/_index.md");
		expect(mockOpenInDefaultApp).not.toHaveBeenCalled();
	});

	test("opens the catalog folder with showInFolder when no item is passed", () => {
		render(<ShowInExplorer />);

		fireEvent.click(screen.getByRole("button", { name: "open-in.finder" }));

		expect(mockShowInFolder).toHaveBeenCalledWith("/Users/me/workspace/my-catalog");
		expect(mockOpenInDefaultApp).not.toHaveBeenCalled();
	});

	test("renders nothing outside Tauri or without an active workspace", () => {
		mockIsTauri = false;
		const { container: webContainer } = render(<ShowInExplorer item={articleItem("my-catalog/guide.md")} />);
		expect(webContainer.innerHTML).toBe("");

		mockIsTauri = true;
		mockWorkspace = null;
		const { container: noWsContainer } = render(<ShowInExplorer item={articleItem("my-catalog/guide.md")} />);
		expect(noWsContainer.innerHTML).toBe("");
	});
});
