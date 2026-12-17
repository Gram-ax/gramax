import { HomeStatusIndicator } from "@components/HomePage/TopMenu/HomeStatusIndicator";
import type { HomeStatus } from "@components/HomePage/TopMenu/homeStatus";
import t from "@ext/localization/locale/translate";
import { fireEvent, render, screen } from "@testing-library/react";

const mockCatalogs = jest.fn<HomeStatus | null, []>();
const mockTools = jest.fn<HomeStatus | null, []>();

jest.mock("@components/HomePage/AvailableCatalogs/useAvailableCatalogsStatus", () => ({
	useAvailableCatalogsStatus: () => mockCatalogs(),
}));
jest.mock("@ext/workspaceTools/components", () => ({ useWorkspaceToolsStatus: () => mockTools() }));

const catalogsLoading: HomeStatus = { kind: "loading", title: "Loading catalogs" };
const catalogsError: HomeStatus = {
	kind: "error",
	title: "Catalogs failed",
	retry: { label: "Retry", run: jest.fn() },
};
const toolsLoading: HomeStatus = { kind: "loading", title: "Loading shared materials" };
const toolsWarning: HomeStatus = {
	kind: "warning",
	title: "Update failed",
	text: "Offline.",
	hint: "Check the network.",
};

const renderIndicator = (catalogs: HomeStatus | null, tools: HomeStatus | null) => {
	mockCatalogs.mockReturnValue(catalogs);
	mockTools.mockReturnValue(tools);
	return render(<HomeStatusIndicator />);
};
const indicator = () => screen.queryByTestId("home-status");

describe("HomeStatusIndicator", () => {
	beforeEach(() => jest.clearAllMocks());

	test("is absent while nothing loads or fails", () => {
		renderIndicator(null, null);

		expect(indicator()).toBeNull();
	});

	test.each([
		["catalogs load", catalogsLoading, null, "loading"],
		["shared materials load", null, toolsLoading, "loading"],
		["shared materials fail to update", null, toolsWarning, "warning"],
		["catalogs fail", catalogsError, null, "error"],
	] as const)("is one icon when %s", (_, catalogs, tools, summary) => {
		renderIndicator(catalogs, tools);

		expect(screen.getAllByTestId("home-status")).toHaveLength(1);
		expect(indicator().getAttribute("data-status")).toBe(summary);
	});

	test("shows one icon for two sources, the worst state wins, and the popover lists both", () => {
		renderIndicator(catalogsError, toolsLoading);

		expect(screen.getAllByTestId("home-status")).toHaveLength(1);
		expect(indicator().getAttribute("data-status")).toBe("error");
		fireEvent.click(indicator());
		const details = screen.getByTestId("home-status-details").textContent;
		expect(details).toContain("Catalogs failed");
		expect(details).toContain("Loading shared materials");
	});

	test("a failed source offers its own retry in the popover", () => {
		renderIndicator(catalogsError, toolsWarning);

		fireEvent.click(indicator());
		fireEvent.click(screen.getByRole("button", { name: "Retry" }));

		expect(catalogsError.retry.run).toHaveBeenCalledTimes(1);
	});

	test("closing the notification keeps the error icon and allows reopening it", () => {
		renderIndicator(catalogsError, null);
		fireEvent.click(indicator());
		fireEvent.click(screen.getByRole("button", { name: t("close") }));

		expect(screen.queryByTestId("home-status-details")).toBeNull();
		expect(indicator().getAttribute("data-status")).toBe("error");

		fireEvent.click(indicator());
		expect(screen.getByRole("status").textContent).toContain("Catalogs failed");
	});

	test("keeps the notification open while retrying and offers retry again after another failure", () => {
		const { rerender } = renderIndicator(catalogsError, null);
		fireEvent.click(indicator());
		fireEvent.click(screen.getByRole("button", { name: "Retry" }));
		mockCatalogs.mockReturnValue(catalogsLoading);
		rerender(<HomeStatusIndicator />);

		expect(screen.getByRole("status").getAttribute("aria-busy")).toBe("true");
		expect(screen.getByRole("status").textContent).toContain("Loading catalogs");
		expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();

		mockCatalogs.mockReturnValue(catalogsError);
		rerender(<HomeStatusIndicator />);
		fireEvent.click(screen.getByRole("button", { name: "Retry" }));
		expect(catalogsError.retry.run).toHaveBeenCalledTimes(2);
	});

	test("removes a resolved error and leaves a later error closed until requested", () => {
		const { rerender } = renderIndicator(catalogsError, null);
		fireEvent.click(indicator());
		mockCatalogs.mockReturnValue(null);
		rerender(<HomeStatusIndicator />);

		expect(indicator()).toBeNull();
		expect(screen.queryByTestId("home-status-details")).toBeNull();

		mockCatalogs.mockReturnValue(catalogsError);
		rerender(<HomeStatusIndicator />);
		expect(indicator()).not.toBeNull();
		expect(screen.queryByTestId("home-status-details")).toBeNull();
	});
});
