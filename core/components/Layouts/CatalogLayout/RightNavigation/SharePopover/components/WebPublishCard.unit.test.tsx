import { tryCopyToClipboard } from "@core-ui/utils/clipboard";
import type { StaticSiteState } from "@ext/enterprise-cloud/GesCloudApi";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { WebPublishTarget } from "../model/webPublishScope";
import { FINISH_SETTLE_MS, WebPublishCard } from "./WebPublishCard";

const mockPublish = jest.fn();
const mockUnpublish = jest.fn();
const mockCancelBuild = jest.fn();
const mockSearchIndexingChange = jest.fn();
jest.mock("./StaticSiteBranchSelect", () => ({
	StaticSiteBranchSelect: ({ value, onChange }: { value: string; onChange: (branch: string) => void }) => (
		<button onClick={() => onChange("develop")} type="button">
			Branch {value}
		</button>
	),
}));
let mockCurrentBranch: { name: string } | null = { name: "master" };
let mockBranches: { name: string; remoteName?: string }[] = [];
jest.mock("@ext/git/actions/Branch/BranchPanel/logic/useBranches", () => ({
	useBranches: () => ({ branches: mockBranches }),
}));
const PUSHED_BRANCHES = ["master", "main", "develop"].map((name) => ({ name, remoteName: "origin" }));
jest.mock("@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	default: {
		get branch() {
			return mockCurrentBranch;
		},
	},
}));
jest.mock("@ui-kit/Icon", () => ({ Icon: () => null }));
jest.mock("@core-ui/utils/clipboard", () => ({ tryCopyToClipboard: jest.fn().mockResolvedValue(true) }));
jest.mock("./StaticSiteHistory", () => ({
	StaticSiteHistoryButton: () => (
		<button aria-label="Hosting history" type="button">
			Hosting history
		</button>
	),
}));

const SITE_URL = "https://site-1.sites.example.com/docs";
const CATALOG: WebPublishTarget = { level: "catalog", scopePath: "", titlePath: ["Gramax Board"] };
const SECTION: WebPublishTarget = {
	level: "category",
	scopePath: "prd/cloud",
	titlePath: ["Gramax Board", "PRD", "Cloud"],
};
const PUBLISHED: StaticSiteState = {
	scopePath: "",
	url: SITE_URL,
	branch: "main",
	searchIndexing: false,
	activeBuild: null,
	lastFailure: null,
};

const cardElement = (site: StaticSiteState | null, target = CATALOG) => (
	<TooltipProvider>
		<WebPublishCard
			isRequesting={false}
			onCancelBuild={mockCancelBuild}
			onPublish={mockPublish}
			onSearchIndexingChange={mockSearchIndexingChange}
			onUnpublish={mockUnpublish}
			resourceId="org01/w01/docs"
			site={site}
			target={target}
		/>
	</TooltipProvider>
);

const renderCard = (site: StaticSiteState | null, target = CATALOG) => render(cardElement(site, target));

beforeEach(() => {
	mockBranches = PUSHED_BRANCHES;
});

afterEach(() => {
	jest.clearAllMocks();
	mockCurrentBranch = { name: "master" };
});

describe("WebPublishCard", () => {
	it("publishes a catalog that has never been published from the current branch", () => {
		renderCard(null);

		expect(screen.getByText("Not hosted")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Host the catalog on the web" }));

		expect(mockPublish).toHaveBeenCalledWith("master", false);
	});

	it("waits for a branch before publishing while the current one has not loaded", () => {
		mockCurrentBranch = null;
		renderCard(null);

		const publish = screen.getByRole("button", { name: "Host the catalog on the web" }) as HTMLButtonElement;
		expect(publish.disabled).toBe(true);

		fireEvent.click(screen.getByRole("button", { name: "Branch" }));
		expect(
			(screen.getByRole("button", { name: "Host the catalog on the web" }) as HTMLButtonElement).disabled,
		).toBe(false);
	});

	it("waits for a branch to be chosen while the current one is not pushed", () => {
		mockBranches = [{ name: "master" }, { name: "develop", remoteName: "origin" }];
		renderCard(null);

		expect(screen.getByRole("button", { name: "Branch" })).toBeTruthy();
		const publish = screen.getByRole("button", { name: "Host the catalog on the web" }) as HTMLButtonElement;
		expect(publish.disabled).toBe(true);
	});

	it("waits for a branch while the branches have not loaded", () => {
		mockBranches = [];
		renderCard(null);

		const publish = screen.getByRole("button", { name: "Host the catalog on the web" }) as HTMLButtonElement;
		expect(publish.disabled).toBe(true);
	});

	it("only picks another branch for a site that is not published yet", () => {
		renderCard(null);

		fireEvent.click(screen.getByRole("button", { name: "Branch master" }));

		expect(mockPublish).not.toHaveBeenCalled();
		expect(screen.getByRole("button", { name: "Branch develop" })).toBeTruthy();
	});

	it("shows the copy link button of a published site and hosts it again from another branch", () => {
		renderCard(PUBLISHED);

		expect(screen.getByText("Anyone with the link can open it")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Copy link" })).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Branch main" }));

		expect(mockPublish).toHaveBeenCalledWith("develop", false);
	});

	it("copies the link when the copy button is clicked", async () => {
		renderCard(PUBLISHED);

		await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy link" })));

		expect(tryCopyToClipboard).toHaveBeenCalledWith(SITE_URL, { showPopover: false });
		expect(screen.getByRole("button", { name: "Link copied" })).toBeTruthy();
	});

	it("publishes a site that search engines may show once it is switched on", () => {
		renderCard(null);

		fireEvent.click(screen.getByRole("switch", { name: /Show in search engines/ }));
		fireEvent.click(screen.getByRole("button", { name: "Host the catalog on the web" }));

		expect(mockSearchIndexingChange).not.toHaveBeenCalled();
		expect(mockPublish).toHaveBeenCalledWith("master", true);
	});

	it("shows or hides a published site in search engines right away", () => {
		renderCard({ ...PUBLISHED, searchIndexing: true });

		const toggle = screen.getByRole("switch", { name: /Show in search engines/ });
		expect(toggle.getAttribute("aria-checked")).toBe("true");
		fireEvent.click(toggle);

		expect(mockSearchIndexingChange).toHaveBeenCalledWith(false);
		expect(mockPublish).not.toHaveBeenCalled();
	});

	it("keeps showing the branch the site is hosted from until the server takes another one", () => {
		renderCard(PUBLISHED);

		fireEvent.click(screen.getByRole("button", { name: "Branch main" }));

		expect(screen.getByRole("button", { name: "Branch main" })).toBeTruthy();
	});

	it("keeps search engines as they are when the site is hosted again from another branch", () => {
		renderCard({ ...PUBLISHED, searchIndexing: true });

		fireEvent.click(screen.getByRole("button", { name: "Branch main" }));

		expect(mockPublish).toHaveBeenCalledWith("develop", true);
	});

	it("applies the saved search indexing again after it failed to", () => {
		renderCard({
			...PUBLISHED,
			searchIndexing: true,
			lastFailure: { kind: "indexing", errorCode: "indexing_failed", finishedAt: "2026-11-19T10:00:00Z" },
		});

		fireEvent.click(screen.getByRole("button", { name: "Retry" }));

		expect(mockSearchIndexingChange).toHaveBeenCalledWith(true);
	});

	it("offers no retry for a failed build", () => {
		renderCard({
			...PUBLISHED,
			lastFailure: { kind: "build", errorCode: "build_failed", finishedAt: "2026-11-19T10:00:00Z" },
		});

		expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
	});

	it("shows the site being published without a way to publish it again", () => {
		renderCard({ ...PUBLISHED, activeBuild: { kind: "build", cancelRequested: false } });

		expect(screen.getAllByText("Hosting…").length).toBeGreaterThan(0);
		expect(screen.queryByRole("button", { name: "Host the catalog on the web" })).toBeNull();
		expect(screen.queryByRole("button", { name: "Copy link" })).toBeNull();
	});

	it("cancels the site being published", () => {
		renderCard({ ...PUBLISHED, activeBuild: { kind: "build", cancelRequested: false } });

		fireEvent.click(screen.getByRole("button", { name: "Cancel hosting" }));

		expect(mockCancelBuild).toHaveBeenCalledTimes(1);
	});

	it("shows the build being cancelled without a way to cancel it again", () => {
		renderCard({ ...PUBLISHED, activeBuild: { kind: "build", cancelRequested: true } });

		expect(screen.getAllByText("Cancelling hosting…").length).toBeGreaterThan(0);
		expect(screen.queryByRole("button", { name: "Cancel hosting" })).toBeNull();
		expect(screen.queryByRole("button", { name: "Host the catalog on the web" })).toBeNull();
	});

	it("removes the hosting only once it is confirmed", () => {
		renderCard(PUBLISHED);

		fireEvent.click(screen.getByRole("button", { name: "Remove hosting" }));
		expect(mockUnpublish).not.toHaveBeenCalled();

		const dialog = screen.getByRole("alertdialog");
		fireEvent.click(within(dialog).getByRole("button", { name: "Remove hosting" }));

		expect(mockUnpublish).toHaveBeenCalledTimes(1);
	});

	it("names the section it hosts and warns that a section hosted again gets a new address", () => {
		renderCard({ ...PUBLISHED, scopePath: SECTION.scopePath }, SECTION);

		expect(screen.getByText("Cloud")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Remove hosting" }));

		expect(within(screen.getByRole("alertdialog")).getByText(/If you host the section again/)).toBeTruthy();
	});

	it("hosts a section that has never been hosted", () => {
		renderCard(null, SECTION);

		fireEvent.click(screen.getByRole("button", { name: "Host the section on the web" }));

		expect(mockPublish).toHaveBeenCalledWith("master", false);
	});

	it("tells that the section is gone from the branch while the site keeps its last version", () => {
		renderCard(
			{
				...PUBLISHED,
				scopePath: SECTION.scopePath,
				lastFailure: { kind: "build", errorCode: "scope_not_found", finishedAt: "2026-11-19T10:00:00Z" },
			},
			SECTION,
		);

		expect(screen.getByText("Failed to update the site, its link opens the previous version.")).toBeTruthy();
		expect(screen.getByText(/The section is not in the chosen branch/)).toBeTruthy();
		expect(screen.getByRole("button", { name: "Copy link" })).toBeTruthy();
	});

	it("shows the hosting being removed without the link or a way to change the branch", () => {
		renderCard({ ...PUBLISHED, activeBuild: { kind: "unpublish", cancelRequested: false } });

		expect(screen.getAllByText("Removing hosting…").length).toBeGreaterThan(0);
		expect(screen.queryByRole("button", { name: "Copy link" })).toBeNull();
	});

	it("smoothly finishes the progress bar to 100% before showing the published link", () => {
		jest.useFakeTimers();
		try {
			const { rerender } = renderCard({ ...PUBLISHED, activeBuild: { kind: "build", cancelRequested: false } });
			act(() => jest.advanceTimersByTime(5_000));

			rerender(cardElement(PUBLISHED));

			const progressbar = screen.getByRole("progressbar");
			expect(Number(progressbar.getAttribute("aria-valuenow"))).toBeLessThan(100);
			fireEvent.click(screen.getByRole("button", { name: "Cancel hosting" }));
			expect(mockCancelBuild).not.toHaveBeenCalled();
			expect(screen.queryByRole("button", { name: "Copy link" })).toBeNull();

			act(() => jest.advanceTimersByTime(1_500));
			expect(Number(screen.getByRole("progressbar").getAttribute("aria-valuenow"))).toBe(100);
			expect(screen.queryByRole("button", { name: "Copy link" })).toBeNull();

			act(() => jest.advanceTimersByTime(FINISH_SETTLE_MS));
			expect(screen.queryByRole("progressbar")).toBeNull();
			expect(screen.getByRole("button", { name: "Copy link" })).toBeTruthy();
		} finally {
			jest.useRealTimers();
		}
	});

	it("does not hold the progress bar when a build finishes with a failure or cancellation", () => {
		const failed = renderCard({ ...PUBLISHED, activeBuild: { kind: "build", cancelRequested: false } });
		failed.rerender(
			cardElement({
				...PUBLISHED,
				lastFailure: { kind: "build", errorCode: "build_failed", finishedAt: "2026-11-19T10:00:00Z" },
			}),
		);
		expect(screen.queryByRole("progressbar")).toBeNull();
		expect(screen.getByRole("button", { name: "Copy link" })).toBeTruthy();
		failed.unmount();

		const cancelled = renderCard({ ...PUBLISHED, activeBuild: { kind: "build", cancelRequested: true } });
		cancelled.rerender(cardElement(PUBLISHED));
		expect(screen.queryByRole("progressbar")).toBeNull();
		expect(screen.getByRole("button", { name: "Copy link" })).toBeTruthy();
	});
});
