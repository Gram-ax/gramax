import {
	resetShareExportStore,
	useShareExportStore,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareExportStore";
import type { SharePopoverPreferences } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/sharePopoverPreferences";
import { useSharePopoverStore } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/sharePopoverStore";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { ShareComponent } from "./ShareComponent";

let mockOpenChange: (open: boolean) => void;
let mockPath = "/catalog/article";
let mockIsCloud = false;
let mockGesUrl = "";
let mockCanPublishToGes = true;
const mockPublishToCloud = jest.fn();
const mockPublishToGes = jest.fn();

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ path: mockPath }) }));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: { data: { name: string } }) => unknown) =>
		selector({ data: { name: "docs" } }),
}));
jest.mock("@components/Layouts/CatalogLayout/RightNavigation/SharePopover/hooks/useShareState", () => ({
	useShareState: () => ({ status: "reader", canLoadAccess: false, organizationMembers: [], isCloud: mockIsCloud }),
}));
jest.mock("@ext/enterprise-cloud/components/Catalog/ConnectStorage", () => ({
	useGesCloudPublishNewCatalog: () => ({ publish: mockPublishToCloud, isPublishing: false }),
}));
jest.mock("@ext/enterprise/components/Catalog/GesConnectStorage", () => ({
	useGesPublishNewCatalog: () => ({
		publish: mockPublishToGes,
		isPublishing: false,
		canPublish: mockCanPublishToGes,
	}),
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	default: {
		get value() {
			return { conf: { enterprise: { gesUrl: mockGesUrl } } };
		},
	},
}));
jest.mock("@ext/storage/logic/utils/useHasRemoteStorage", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	default: () => false,
}));
jest.mock("@ext/catalog/actions/ConnectStorage", () => ({
	ConnectStorageDialog: ({ open }: { open: boolean }) => (open ? <div>Connect storage dialog</div> : null),
}));
jest.mock("@ext/wordExport/components/UnsupportedElementsDialog", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	default: ({ onContinue, onCancel }: { onContinue: () => void; onCancel: () => void }) => (
		<div>
			<span>Unsupported elements dialog</span>
			<button onClick={onContinue} type="button">
				Continue docx
			</button>
			<button onClick={onCancel} type="button">
				Dismiss docx
			</button>
		</div>
	),
}));
jest.mock("@components/Layouts/CatalogLayout/RightNavigation/SharePopover/components/SharePopoverContent", () => ({
	SharePopoverContent: ({
		preferences,
		onPreferencesChange,
		onPublishCatalog,
	}: {
		preferences: SharePopoverPreferences;
		onPreferencesChange: (value: Partial<SharePopoverPreferences>) => void;
		onPublishCatalog?: () => void;
	}) => (
		<div>
			<output data-testid="preferences">{JSON.stringify(preferences)}</output>
			<button onClick={() => onPreferencesChange({ tab: "export", shareLevel: "article" })} type="button">
				Leave on export
			</button>
			<button disabled={!onPublishCatalog} onClick={onPublishCatalog} type="button">
				Publish catalog
			</button>
		</div>
	),
}));
jest.mock("@ui-kit/Popover", () => ({
	Popover: ({
		children,
		open,
		onOpenChange,
	}: {
		children: ReactNode;
		open: boolean;
		onOpenChange: typeof mockOpenChange;
	}) => {
		mockOpenChange = onOpenChange;
		return <div data-open={open}>{children}</div>;
	},
	PopoverTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
	PopoverContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
jest.mock("@ui-kit/Tooltip", () => ({
	Tooltip: ({ children }: { children: ReactNode }) => <>{children}</>,
	TooltipTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
	TooltipContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

describe("ShareComponent preferences", () => {
	it("defaults export level to article", () => {
		render(<ShareComponent />);
		act(() => mockOpenChange(true));

		expect(JSON.parse(screen.getByTestId("preferences").textContent)).toMatchObject({
			exportLevel: "article",
		});
	});

	it("keeps the tab and level the user left between openings", () => {
		render(<ShareComponent />);
		act(() => mockOpenChange(true));
		fireEvent.click(screen.getByRole("button", { name: "Leave on export" }));
		act(() => mockOpenChange(false));
		act(() => mockOpenChange(true));

		expect(JSON.parse(screen.getByTestId("preferences").textContent)).toMatchObject({
			tab: "export",
			shareLevel: "article",
		});
	});
});

describe("Opening the popover for a tree item", () => {
	const item = { ref: { path: "catalog/other.md" }, pathname: "/catalog/other", title: "Other" } as ItemLink;
	const isOpen = (container: HTMLElement) => container.querySelector("[data-open]").getAttribute("data-open");

	it("opens on the tab a menu asks for and forgets the item once closed", () => {
		const { container } = render(<ShareComponent />);
		act(() => useSharePopoverStore.getState().open({ tab: "export", exportLevel: "article" }, item));

		expect(isOpen(container)).toBe("true");
		expect(JSON.parse(screen.getByTestId("preferences").textContent)).toMatchObject({ tab: "export" });
		expect(useSharePopoverStore.getState().target).toBe(item);
		act(() => mockOpenChange(false));
		expect(useSharePopoverStore.getState().target).toBeNull();
	});

	it("closes when another page opens, so it never shares the item it was opened for there", () => {
		const { container, rerender } = render(<ShareComponent />);
		act(() => useSharePopoverStore.getState().open({ tab: "share", shareLevel: "article" }, item));
		mockPath = "/catalog/next";
		rerender(<ShareComponent />);

		expect(isOpen(container)).toBe("false");
		expect(useSharePopoverStore.getState().target).toBeNull();
	});
});

describe("Publishing an unpublished catalog from the popover", () => {
	const isPopoverOpen = (container: HTMLElement) => container.querySelector("[data-open]")?.getAttribute("data-open");

	beforeEach(() => {
		mockIsCloud = false;
		mockGesUrl = "";
		mockCanPublishToGes = true;
		mockPublishToCloud.mockClear();
		mockPublishToGes.mockClear();
	});

	it("closes the popover and opens the storage form outside it", () => {
		const { container } = render(<ShareComponent />);
		act(() => mockOpenChange(true));
		fireEvent.click(screen.getByRole("button", { name: "Publish catalog" }));
		expect(isPopoverOpen(container)).toBe("false");
		expect(screen.getByText("Connect storage dialog")).toBeTruthy();
		expect(mockPublishToCloud).not.toHaveBeenCalled();
	});

	it("closes the popover and starts the Cloud publication", () => {
		mockIsCloud = true;
		const { container } = render(<ShareComponent />);
		act(() => mockOpenChange(true));
		fireEvent.click(screen.getByRole("button", { name: "Publish catalog" }));
		expect(isPopoverOpen(container)).toBe("false");
		expect(mockPublishToCloud).toHaveBeenCalledTimes(1);
		expect(screen.queryByText("Connect storage dialog")).toBeNull();
	});

	it("closes the popover and starts the GES publication", () => {
		mockGesUrl = "https://ges.test";
		const { container } = render(<ShareComponent />);
		act(() => mockOpenChange(true));
		fireEvent.click(screen.getByRole("button", { name: "Publish catalog" }));
		expect(isPopoverOpen(container)).toBe("false");
		expect(mockPublishToGes).toHaveBeenCalledTimes(1);
		expect(screen.queryByText("Connect storage dialog")).toBeNull();
	});

	it("disables publishing in GES without a signed-in GES source", () => {
		mockGesUrl = "https://ges.test";
		mockCanPublishToGes = false;
		render(<ShareComponent />);
		act(() => mockOpenChange(true));
		expect((screen.getByRole("button", { name: "Publish catalog" }) as HTMLButtonElement).disabled).toBe(true);
	});
});

describe("Background export lifecycle in ShareComponent", () => {
	afterEach(() => {
		resetShareExportStore();
	});

	it("shows the DOCX unsupported elements dialog even when the popover is closed", () => {
		render(<ShareComponent />);
		act(() => {
			useShareExportStore.setState({
				unsupported: {
					elements: [{ article: { id: "a1", title: "A", link: "/a" }, elements: [] }],
					params: { titlePage: false, tocPage: false, titleNumber: false },
					job: {
						catalogName: "docs",
						format: "docx",
						level: "catalog",
						target: { fileName: "docs", isCategory: false, title: "Docs" },
					},
					deps: { apiUrlCreator: {} as never, catalog: {} as never, isBufferPlatform: false },
				},
			});
		});

		expect(screen.getByText("Unsupported elements dialog")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Dismiss docx" }));
		expect(screen.queryByText("Unsupported elements dialog")).toBeNull();
	});

	it("does not show the DOCX unsupported elements dialog from a different catalog", () => {
		render(<ShareComponent />);
		act(() => {
			useShareExportStore.setState({
				unsupported: {
					elements: [{ article: { id: "a1", title: "A", link: "/a" }, elements: [] }],
					params: { titlePage: false, tocPage: false, titleNumber: false },
					job: {
						catalogName: "other-catalog",
						format: "docx",
						level: "catalog",
						target: { fileName: "other", isCategory: false, title: "Other" },
					},
					deps: { apiUrlCreator: {} as never, catalog: {} as never, isBufferPlatform: false },
				},
			});
		});

		expect(screen.queryByText("Unsupported elements dialog")).toBeNull();
	});

	it("cancels an active PDF export and dismisses unsupported dialog on catalog unmount", () => {
		const cancelPdfSpy = jest.spyOn(useShareExportStore.getState(), "cancelPdfIfActive");
		const dismissSpy = jest.spyOn(useShareExportStore.getState(), "dismissUnsupported");

		const { unmount } = render(<ShareComponent />);
		unmount();

		expect(cancelPdfSpy).toHaveBeenCalledTimes(1);
		expect(dismissSpy).toHaveBeenCalledTimes(1);
		cancelPdfSpy.mockRestore();
		dismissSpy.mockRestore();
	});
});
