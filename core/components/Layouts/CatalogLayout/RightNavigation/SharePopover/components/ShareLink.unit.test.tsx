import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ShareLink } from "./ShareLink";

const mockCopy = jest.fn();
let mockIsDocportal = false;
let mockIsStatic = false;
jest.mock("@core-ui/hooks/usePlatform", () => ({
	usePlatform: () => ({ isDocportal: mockIsDocportal, isStatic: mockIsStatic }),
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => ({
		getDocportalHomeLogo: (theme: string, isMobile: boolean) =>
			`/api/home-logo?theme=${theme}&isMobile=${isMobile}`,
	}),
}));
jest.mock("@core-ui/utils/clipboard", () => ({ tryCopyToClipboard: (...args: unknown[]) => mockCopy(...args) }));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	default: { value: { domain: "https://example.com" } },
}));
jest.mock("@core-ui/ContextServices/WorkspaceAssetsService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	default: { value: () => ({ homeLogo: "/custom-logo.svg" }) },
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (select: (state: unknown) => unknown) =>
		select({ data: { title: "Catalog", link: { pathname: "catalog" } } }),
}));
jest.mock("@ext/storage/logic/utils/useStorage", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	default: () => null,
}));
jest.mock("@core-ui/hooks/useEditorUrl", () => ({ useEditorUrl: () => "https://example.com" }));
jest.mock("@core-ui/ContextServices/GitIndexService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	INDEX_CHANGING_COMMANDS: new Set(),
	default: {},
}));

const article = { pathname: "/article", title: "Article" };

describe("ShareLink card", () => {
	beforeEach(() => {
		mockCopy.mockReset();
		mockIsDocportal = false;
		mockIsStatic = false;
	});

	it("links the item it is given, which may be a tree item other than the open article", async () => {
		mockCopy.mockResolvedValue(true);
		render(
			<ShareLink
				canEditAccess
				isOpenSource={false}
				level="article"
				target={{ pathname: "/other", title: "Other article" }}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: /Other article/ }));
		await waitFor(() => expect(mockCopy).toHaveBeenCalledWith("https://example.com/other", { showPopover: false }));
	});

	it("shows confirmation only after a successful copy and uses the configured logo", async () => {
		mockCopy.mockResolvedValue(true);
		const { container } = render(<ShareLink canEditAccess isOpenSource={false} level="article" target={article} />);
		expect(container.querySelector("img")?.getAttribute("src")).toBe("/custom-logo.svg");
		fireEvent.click(screen.getByRole("button", { name: /Article/ }));
		await waitFor(() => expect(screen.getByRole("status")).toBeTruthy());
		expect(mockCopy).toHaveBeenCalledWith(expect.any(String), { showPopover: false });
	});

	it("takes the logo from the docportal server, which serves the default one itself", () => {
		mockIsDocportal = true;
		const { container } = render(<ShareLink canEditAccess isOpenSource={false} level="catalog" target={article} />);
		expect(container.querySelector("img")?.getAttribute("src")).toMatch(/^\/api\/home-logo\?/);
	});

	it("does not show success when copying fails", async () => {
		mockCopy.mockResolvedValue(false);
		render(<ShareLink canEditAccess isOpenSource={false} level="article" target={article} />);
		fireEvent.click(screen.getByRole("button", { name: /Article/ }));
		await waitFor(() => expect(mockCopy).toHaveBeenCalled());
		expect(screen.queryByRole("status")).toBeNull();
	});

	it("hides the repository access hint on a static site", () => {
		mockIsStatic = true;
		render(<ShareLink canEditAccess={false} isOpenSource level="catalog" target={article} />);
		expect(screen.queryByText(/Make sure the recipient has access/)).toBeNull();
	});

	it("shows copied feedback only on the clicked element", async () => {
		mockCopy.mockResolvedValue(true);
		const { unmount } = render(<ShareLink canEditAccess isOpenSource={false} level="article" target={article} />);

		const copyButton = screen.getByRole("button", { name: "Copy link" });
		fireEvent.click(copyButton);
		await waitFor(() => expect(screen.getByRole("button", { name: "Link copied" })).toBe(copyButton));
		expect(copyButton.querySelector("svg.lucide-check")).toBeTruthy();
		expect(screen.queryByRole("status")).toBeNull();
		unmount();

		render(<ShareLink canEditAccess isOpenSource={false} level="article" target={article} />);
		fireEvent.click(screen.getByRole("button", { name: /Article/ }));
		await waitFor(() => expect(screen.getByRole("status")).toBeTruthy());
		expect(screen.getByRole("button", { name: "Copy link" }).querySelector("svg.lucide-check")).toBeNull();
	});
});
