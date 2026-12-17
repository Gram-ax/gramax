import { tryCopyToClipboard } from "@core-ui/utils/clipboard";
import openNewTab from "@core-ui/utils/openNewTab";
import type { StaticSiteState } from "@ext/enterprise-cloud/GesCloudApi";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";
import { OtherStaticSites } from "./OtherStaticSites";

jest.mock("@core-ui/stores/ItemLinksStore/ItemLinksStore.provider", () => ({ useItemLinks: () => [] }));
jest.mock("@core-ui/utils/clipboard", () => ({ tryCopyToClipboard: jest.fn().mockResolvedValue(true) }));
jest.mock("@core-ui/utils/openNewTab", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	default: jest.fn(),
}));
jest.mock("@ui-kit/Icon", () => ({ Icon: () => null }));
// The menu is always open, its items are buttons.
jest.mock("@ui-kit/Dropdown", () => ({
	DropdownMenu: ({ children }: { children: ReactNode }) => children,
	DropdownMenuContent: ({ children }: { children: ReactNode }) => children,
	DropdownMenuTriggerButton: () => null,
	DropdownMenuSeparator: () => null,
	DropdownMenuItem: ({ children, onSelect }: { children: ReactNode; onSelect: () => void }) => (
		<button onClick={onSelect} type="button">
			{children}
		</button>
	),
}));
jest.mock("@ui-kit/ConfirmPopover", () => ({
	ConfirmMenuItem: ({ children }: { children: ReactNode }) => <button type="button">{children}</button>,
}));
jest.mock("./StaticSiteHistory", () => ({
	StaticSiteHistorySubMenu: () => <span>Hosting history</span>,
}));

const SITE_URL = "https://site-1.sites.example.com/docs";
const PUBLISHED: StaticSiteState = {
	scopePath: "prd/cloud",
	url: SITE_URL,
	branch: "main",
	searchIndexing: false,
	activeBuild: null,
	lastFailure: null,
};

const mockUnpublish = jest.fn();
const mockSearchIndexingChange = jest.fn();

const renderSites = (site: StaticSiteState) =>
	render(
		<TooltipProvider>
			<OtherStaticSites
				catalog={{ name: "docs", title: "Docs" }}
				disabled={false}
				onSearchIndexingChange={mockSearchIndexingChange}
				onUnpublish={mockUnpublish}
				resourceId="org01/w01/docs"
				sites={[site]}
			/>
		</TooltipProvider>,
	);

describe("OtherStaticSites", () => {
	beforeEach(() => jest.clearAllMocks());

	it("says whether search engines show a hosted site", () => {
		renderSites(PUBLISHED);
		expect(screen.getByText("Not shown in search engines")).toBeTruthy();
	});

	it("puts a failure before the search engines line", () => {
		renderSites({
			...PUBLISHED,
			searchIndexing: true,
			lastFailure: { kind: "indexing", errorCode: null, finishedAt: "2026-11-26T10:00:00Z" },
		});
		expect(screen.getByText("Failed to change whether search engines show the site.")).toBeTruthy();
		expect(screen.queryByText("Shown in search engines")).toBeNull();
	});

	it("copies the link instead of opening the site", async () => {
		renderSites(PUBLISHED);

		await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy link" })));

		expect(tryCopyToClipboard).toHaveBeenCalledWith(SITE_URL, { showPopover: false });
		expect(openNewTab).not.toHaveBeenCalled();
	});

	it("opens the site of a section from the menu", () => {
		renderSites(PUBLISHED);

		fireEvent.click(screen.getByRole("button", { name: "Go to the section" }));

		expect(openNewTab).toHaveBeenCalledWith(SITE_URL);
	});

	it("adds a hidden site to search engines and removes a shown one", () => {
		const { unmount } = renderSites(PUBLISHED);
		fireEvent.click(screen.getByRole("button", { name: "Add to search engines" }));
		expect(mockSearchIndexingChange).toHaveBeenLastCalledWith("prd/cloud", true);
		unmount();

		renderSites({ ...PUBLISHED, searchIndexing: true });
		expect(screen.getByText("Shown in search engines")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Remove from search engines" }));
		expect(mockSearchIndexingChange).toHaveBeenLastCalledWith("prd/cloud", false);
	});

	it("has nothing to copy or open while the site is being removed", () => {
		renderSites({ ...PUBLISHED, activeBuild: { kind: "unpublish", cancelRequested: false } });

		expect(screen.getByText("Removing hosting…")).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Copy link" })).toBeNull();
		expect(screen.queryByRole("button", { name: "Go to the section" })).toBeNull();
	});
});
