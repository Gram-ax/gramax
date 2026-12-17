import type { StaticSiteEventRecord } from "@ext/enterprise-cloud/GesCloudApi";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";
import { StaticSiteHistoryButton, StaticSiteHistorySubMenu } from "./StaticSiteHistory";

const mockGetStaticSiteEvents = jest.fn<Promise<StaticSiteEventRecord[]>, [string, string]>();

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	default: { value: { conf: { enterpriseCloud: { url: "https://cloud.example.com" } } } },
}));
jest.mock("@ext/enterprise-cloud/GesCloudApi", () => ({
	GesCloudApi: jest.fn().mockImplementation(() => ({
		getStaticSiteEvents: (...args: [string, string]) => mockGetStaticSiteEvents(...args),
	})),
}));
jest.mock("@ui-kit/Icon", () => ({ Icon: () => null }));
jest.mock("@ui-kit/Loader", () => ({ Loader: () => <span>Loading…</span> }));
jest.mock("@ui-kit/Popover", () => ({
	Popover: ({
		children,
		open,
		onOpenChange,
	}: {
		children: ReactNode;
		open: boolean;
		onOpenChange: (next: boolean) => void;
	}) => (
		<div data-open={open}>
			<button onClick={() => onOpenChange(!open)} type="button">
				toggle-popover
			</button>
			{open && children}
		</div>
	),
	PopoverTrigger: ({ children }: { children: ReactNode }) => children,
	PopoverContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
jest.mock("@ui-kit/Dropdown", () => ({
	DropdownMenuSub: ({ children, onOpenChange }: { children: ReactNode; onOpenChange: (next: boolean) => void }) => (
		<div>
			<button onClick={() => onOpenChange(true)} type="button">
				open-submenu
			</button>
			{children}
		</div>
	),
	DropdownMenuSubTrigger: ({ children }: { children: ReactNode }) => <div>{children}</div>,
	DropdownMenuSubContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

const RESOURCE_ID = "org01/w01/docs";

describe("StaticSiteHistory", () => {
	beforeEach(() => jest.clearAllMocks());

	it("loads events only when opened and renders actor, action and empty/error states", async () => {
		mockGetStaticSiteEvents.mockResolvedValue([
			{
				id: "2",
				type: "republished",
				branch: "develop",
				actor: { name: "Maria Belova", email: "maria@example.com" },
				createdAt: "2026-10-12T14:20:00Z",
			},
			{
				id: "1",
				type: "indexing_enabled",
				branch: null,
				actor: { name: "Maria Belova", email: "maria@example.com" },
				createdAt: "2026-10-12T14:00:00Z",
			},
		]);

		render(
			<TooltipProvider>
				<StaticSiteHistoryButton resourceId={RESOURCE_ID} scopePath="prd/cloud" />
			</TooltipProvider>,
		);
		expect(mockGetStaticSiteEvents).not.toHaveBeenCalled();

		await act(async () => fireEvent.click(screen.getByRole("button", { name: "toggle-popover" })));

		expect(mockGetStaticSiteEvents).toHaveBeenCalledWith(RESOURCE_ID, "prd/cloud");
		expect(screen.getByText(/re-hosted from branch develop/)).toBeTruthy();
		expect(screen.getByText(/added to search engines/)).toBeTruthy();
	});

	it("shows the empty message when there are no events", async () => {
		mockGetStaticSiteEvents.mockResolvedValue([]);

		render(<StaticSiteHistorySubMenu resourceId={RESOURCE_ID} scopePath="" />);
		await act(async () => fireEvent.click(screen.getByRole("button", { name: "open-submenu" })));

		expect(screen.getByText("Nothing has been hosted yet")).toBeTruthy();
	});

	it("shows an error alert and retries on click", async () => {
		mockGetStaticSiteEvents.mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce([]);

		render(<StaticSiteHistoryButton resourceId={RESOURCE_ID} scopePath="" />);
		await act(async () => fireEvent.click(screen.getByRole("button", { name: "toggle-popover" })));

		expect(screen.getByRole("alert")).toBeTruthy();
		expect(screen.getByText("Failed to load the hosting history.")).toBeTruthy();

		await act(async () => fireEvent.click(screen.getByRole("button", { name: "Retry" })));

		expect(mockGetStaticSiteEvents).toHaveBeenCalledTimes(2);
		expect(screen.getByText("Nothing has been hosted yet")).toBeTruthy();
	});
});
