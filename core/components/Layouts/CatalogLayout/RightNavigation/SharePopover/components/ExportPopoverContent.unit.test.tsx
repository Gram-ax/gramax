import {
	resetShareExportStore,
	useShareExportStore,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareExportStore";
import type { SharePopoverPreferences } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/sharePopoverPreferences";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ExportPopoverContent } from "./ExportPopoverContent";

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	default: {
		get value() {
			return { pdfTemplates: [], wordTemplates: [] };
		},
	},
}));

jest.mock("@core-ui/hooks/usePlatform", () => ({
	usePlatform: () => ({ isDocportal: false, isStatic: false, isTauri: false, isWeb: true }),
}));

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => ({}),
}));

jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: { data: { name: string; title: string } }) => unknown) =>
		selector({ data: { name: "docs", title: "Docs" } }),
}));

const mockLinks: ItemLink[] = [
	{
		type: ItemType.article,
		ref: { path: "docs/a.md", storageId: "" },
		pathname: "/docs/a",
		title: "Article A",
		fileName: "a",
	} as ItemLink,
];

jest.mock("@core-ui/stores/ItemLinksStore/ItemLinksStore.provider", () => ({
	useItemLinks: () => mockLinks,
}));

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	default: (key: string) => key,
}));

jest.mock("./ExportOptions", () => ({
	ExportOptions: ({ disabled, format, scope }: { disabled?: boolean; format: string; scope: string }) => (
		<div data-disabled={String(Boolean(disabled))} data-testid="export-options">
			{format}:{scope}
		</div>
	),
}));

jest.mock("./ShareProgressButton", () => ({
	ShareProgressButton: ({
		view,
		progress,
		canCancel,
		onCancel,
		onClick,
	}: {
		view: string;
		progress: number;
		canCancel: boolean;
		onCancel: () => void;
		onClick?: () => void;
	}) => (
		<div>
			<output data-testid="export-state">{`${view}:${Math.round(progress)}`}</output>
			{onClick && (
				<button onClick={onClick} type="button">
					Start export
				</button>
			)}
			{canCancel && (
				<button onClick={onCancel} type="button">
					Cancel export
				</button>
			)}
		</div>
	),
}));

const basePreferences: SharePopoverPreferences = {
	exportFormat: "zip",
	exportLevel: "catalog",
	shareLevel: "catalog",
	tab: "export",
	webPublishLevel: "catalog",
};

describe("ExportPopoverContent", () => {
	const originalDebug = window.debug;
	let zipMock: jest.Mock;

	beforeEach(() => {
		resetShareExportStore();
		zipMock = jest.fn();
		window.debug = { ...(originalDebug ?? {}), zip: zipMock } as unknown as typeof window.debug;
	});

	afterEach(() => {
		resetShareExportStore();
		window.debug = originalDebug;
	});

	it("keeps a running export alive across unmount and allows cancelling after remount", async () => {
		let capturedSignal: AbortSignal | undefined;
		let onProgress: ((percent: number) => void) | undefined;
		let resolveZip!: (value: boolean) => void;
		zipMock.mockImplementation((_name, options) => {
			capturedSignal = options.signal;
			onProgress = options.onProgress;
			return new Promise<boolean>((resolve) => {
				resolveZip = resolve;
			});
		});

		const { unmount } = render(
			<ExportPopoverContent onPreferencesChange={jest.fn()} preferences={basePreferences} />,
		);

		fireEvent.click(screen.getByRole("button", { name: "Start export" }));
		act(() => onProgress?.(35));
		expect(screen.getByTestId("export-state").textContent).toBe("progress:35");

		// Simulate closing the popover or switching to another tab
		unmount();
		expect(capturedSignal?.aborted).toBe(false);
		expect(useShareExportStore.getState().view).toBe("progress");

		act(() => onProgress?.(60));

		// Reopen on an article with different saved preferences: active ZIP/catalog job stays shown and locked
		render(
			<ExportPopoverContent
				itemRefPath="docs/a.md"
				onPreferencesChange={jest.fn()}
				preferences={{ ...basePreferences, exportFormat: "pdf", exportLevel: "article" }}
			/>,
		);

		expect(screen.getByTestId("export-state").textContent).toBe("progress:60");
		expect(screen.queryByTestId("export-options")).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: "Cancel export" }));
		expect(capturedSignal?.aborted).toBe(true);
		expect(screen.getByTestId("export-state").textContent).toBe("idle:0");

		resolveZip(false);
		await Promise.resolve();
	});
});
