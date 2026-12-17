import GitIndexService from "@core-ui/ContextServices/GitIndexService";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { render } from "@testing-library/react";
import type { ComponentType } from "react";
import { createElement } from "react";
import PublishButton from "./PublishButton";

jest.mock("@core-ui/ContextServices/GitIndexService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: {
		getStatus: jest.fn(() => new Map()),
	},
}));
const mockPublishChangesCount = jest.fn((_args: { isPanelOpen: boolean; isRevision: boolean }) => 1);
jest.mock("@ext/git/core/GitPublish/usePublishChangesCount", () => ({
	usePublishChangesCount: (args: { isPanelOpen: boolean; isRevision: boolean }) => mockPublishChangesCount(args),
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { current: () => ({ path: "/workspace" }) },
}));
jest.mock("@core-ui/hooks/useWatch", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => undefined,
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: unknown) => unknown) => selector({ data: { name: "catalog" } }),
}));
const mockIsRevision = jest.fn(() => false);
jest.mock("@ext/git/actions/Revisions/logic/hooks/useIsRevision", () => ({ useIsRevision: () => mockIsRevision() }));
jest.mock("@ext/git/core/GitMergeRequest/logic/getMrStatus", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => undefined,
}));
jest.mock("@ext/git/core/GitMergeRequest/logic/store/MergeRequestStore", () => ({
	useMergeRequestStore: (selector: (state: unknown) => unknown) =>
		selector({ mergeRequest: undefined, isDraft: false }),
}));
jest.mock("@ext/git/core/GitPublish/PublishPanel/usePublishPanel", () => ({
	usePublishPanel: () => ({ isOpen: false, togglePublishPanel: jest.fn() }),
}));
const mockPublishProgress = jest.fn();
jest.mock("@ext/git/core/GitPublish/usePublishProgress", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (catalogName: string) => mockPublishProgress(catalogName),
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ext/security/logic/Permission/components/PermissionService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { useCheckPermission: () => true },
}));
jest.mock("@ui-kit/Badge", () => ({
	Badge: ({ children }: { children: React.ReactNode }) =>
		require("react").createElement("span", { "data-testid": "badge" }, children),
}));
jest.mock("@ui-kit/FloatingPanel", () => ({ usePanelToggle: () => ({ isOpen: false }) }));
jest.mock("@ui-kit/GlassToolbar", () => ({
	GlassToolbarIcon: ({ icon }: { icon: string }) => require("react").createElement("svg", { "data-icon": icon }),
	GlassToolbarToggleButton: ({
		active: _active,
		children,
		status,
		tooltipText,
		...props
	}: React.ComponentProps<"button"> & { active?: boolean; status?: string; tooltipText?: string }) =>
		require("react").createElement(
			"button",
			{ ...props, "data-status": status, "data-tooltip": tooltipText },
			children,
		),
}));

const MB = 1024 * 1024;
const negotiating = { stage: "Согласование с хранилищем", details: "", sentBytes: 0, totalBytes: 0, speed: "" };
const uploading = {
	stage: "Передача изменений",
	details: "Отправлено 80 объектов из 340",
	sentBytes: 46 * MB,
	totalBytes: 48 * MB,
	speed: "1.80 МБ/с",
};

describe("PublishButton", () => {
	beforeEach(() => {
		jest.mocked(GitIndexService.getStatus).mockReturnValue(new Map());
		mockIsRevision.mockReturnValue(false);
		mockPublishChangesCount.mockReturnValue(1);
		mockPublishProgress.mockReturnValue({ isRunning: false, progress: null });
	});

	it("hides the label but keeps the changes badge in icon-only mode", () => {
		const IconOnlyPublishButton = PublishButton as ComponentType<{ iconOnly: boolean }>;
		const { getByTestId } = render(createElement(IconOnlyPublishButton, { iconOnly: true }));
		const button = getByTestId("publish-trigger");

		expect(button.textContent).toBe("1");
		expect(button.querySelectorAll("[data-icon]")).toHaveLength(1);
		expect(getByTestId("badge").textContent).toBe("1");
	});

	it("shows the warning state and catalog conflict tooltip without replacing the publish label", () => {
		jest.mocked(GitIndexService.getStatus).mockReturnValue(new Map([["article.md", FileStatus.conflict]]));

		const { getByTestId } = render(createElement(PublishButton));
		const button = getByTestId("publish-trigger");

		// The visible label has to stay inside the accessible name, or voice control stops matching it.
		expect(button.getAttribute("aria-label")).toBe("publish-changes. git.publish.catalog-has-conflicts");
		expect(button.getAttribute("data-tooltip")).toBe("git.publish.catalog-has-conflicts");
		expect(button.getAttribute("data-status")).toBe("warning");
		// The icon says what the button does, not what the catalog is in: the warning colour and the
		// name carry the conflict.
		expect(button.querySelector("[data-icon]")?.getAttribute("data-icon")).toBe("cloud-upload");
		expect(button.textContent).toContain("git.publish.to-publish");
		expect(button.textContent).not.toContain("git.publish.catalog-has-conflicts");
	});

	it("spins while the catalog is published, conflict or not", () => {
		jest.mocked(GitIndexService.getStatus).mockReturnValue(new Map([["article.md", FileStatus.conflict]]));
		mockPublishProgress.mockReturnValue({ isRunning: true, progress: null });

		const { getByTestId } = render(createElement(PublishButton));
		const button = getByTestId("publish-trigger");

		expect(button.querySelector("[data-icon]")?.getAttribute("data-icon")).toBe("loader-circle");
		// The conflict is the thing to act on, and the publish that produced it still says where it is.
		expect(button.getAttribute("data-tooltip")).toBe("git.publish.catalog-has-conflicts");
	});

	it("shows the upload icon and no stage while nothing is published", () => {
		const { getByTestId } = render(createElement(PublishButton));
		const button = getByTestId("publish-trigger");

		expect(mockPublishProgress).toHaveBeenCalledWith("catalog");
		expect(button.querySelector("[data-icon]").getAttribute("data-icon")).toBe("cloud-upload");
		expect(button.getAttribute("aria-busy")).toBe("false");
		expect(button.getAttribute("data-tooltip")).toBeNull();
	});

	it("turns the icon into a spinner while the catalog is published", () => {
		mockPublishProgress.mockReturnValue({ isRunning: true, progress: null });

		const { getByTestId } = render(createElement(PublishButton));
		const button = getByTestId("publish-trigger");

		expect(button.querySelector("[data-icon]").getAttribute("data-icon")).toBe("loader-circle");
		expect(button.getAttribute("aria-busy")).toBe("true");
		expect(button.getAttribute("data-tooltip")).toBeNull();
	});

	it("tells the stage in the tooltip, then its objects, the volume and the speed in one phrase", () => {
		mockPublishProgress.mockReturnValue({ isRunning: true, progress: uploading });

		const { getByTestId } = render(createElement(PublishButton));
		const button = getByTestId("publish-trigger");

		expect(button.querySelector("[data-icon]").getAttribute("data-icon")).toBe("loader-circle");
		expect(button.getAttribute("data-tooltip")).toBe(
			"Передача изменений\nОтправлено 80 объектов из 340, 46 git.clone.etc.mb / 48 git.clone.etc.mb, 1.80 МБ/с",
		);
	});

	it("tells a stage that counts nothing by its name alone", () => {
		mockPublishProgress.mockReturnValue({ isRunning: true, progress: negotiating });

		const { getByTestId } = render(createElement(PublishButton));

		expect(getByTestId("publish-trigger").getAttribute("data-tooltip")).toBe("Согласование с хранилищем");
	});

	it("keeps its own name for assistive technology while the tooltip tells the stage", () => {
		mockPublishProgress.mockReturnValue({ isRunning: true, progress: negotiating });

		const { getByTestId } = render(createElement(PublishButton));

		expect(getByTestId("publish-trigger").getAttribute("aria-label")).toBe("publish-changes");
	});

	it("shows no changes badge on a revision, whose statuses are the commit's and not the changes to publish", () => {
		mockIsRevision.mockReturnValue(true);
		const { queryByTestId } = render(createElement(PublishButton));

		expect(mockPublishChangesCount).toHaveBeenCalledWith({ isPanelOpen: false, isRevision: true });
		expect(queryByTestId("badge")).toBeNull();
	});

	it("renders the visible publish count on the badge and hides it when zero", () => {
		mockPublishChangesCount.mockReturnValue(4);
		const { getByTestId, queryByTestId, rerender } = render(createElement(PublishButton));

		expect(mockPublishChangesCount).toHaveBeenCalledWith({ isPanelOpen: false, isRevision: false });
		expect(getByTestId("badge").textContent).toBe("4");

		mockPublishChangesCount.mockReturnValue(0);
		rerender(createElement(PublishButton));
		expect(queryByTestId("badge")).toBeNull();
	});
});
