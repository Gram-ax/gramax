import { PublishProgressDelayContext } from "@ext/git/core/GitPublish/useIsLongPublish";
import type { UsePublishProgress } from "@ext/git/core/GitPublish/usePublishProgress";
import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { RunningPublishStatus } from "./RunningPublishStatus";

const mockPublishProgress = jest.fn<UsePublishProgress, [string]>();
jest.mock("@ext/git/core/GitPublish/usePublishProgress", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (catalogName: string) => mockPublishProgress(catalogName),
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: unknown) => unknown) => selector({ data: { name: "docs:master" } }),
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (key: string) => key,
}));

const idle: UsePublishProgress = {
	isRunning: false,
	progress: null,
	operationId: null,
	status: null,
	cancellable: false,
};
const atUpload: UsePublishProgress = {
	isRunning: true,
	progress: {
		stage: "Передача изменений",
		sentBytes: 0,
		totalBytes: 0,
		overallPercent: 60,
		speed: "1.8 МБ/с",
		transferred: "6.2 МБ",
		total: "25.8 МБ",
		eta: "≈ 11 с",
		details: "Отправлено 80 объектов из 340",
	},
	operationId: "publish-1",
	status: "running",
	cancellable: true,
};

const status = () => (
	<PublishProgressDelayContext.Provider value={0}>
		<TooltipProvider>
			<RunningPublishStatus />
		</TooltipProvider>
	</PublishProgressDelayContext.Provider>
);

describe("RunningPublishStatus", () => {
	it("is nothing while no publish of the open catalog is going", () => {
		mockPublishProgress.mockReturnValue(idle);

		const { container } = render(status());

		expect(mockPublishProgress).toHaveBeenCalledWith("docs");
		expect(container.childElementCount).toBe(0);
	});

	it("shows the same modern progress action for a revived publish", () => {
		mockPublishProgress.mockReturnValue(atUpload);

		render(status());

		expect(screen.getByTestId("publish-action").getAttribute("data-phase")).toBe("publishing");
		expect(
			screen.getByRole("progressbar", { name: "git.publish.progress.publishing" }).getAttribute("aria-valuenow"),
		).toBe("60");
		expect(screen.getByRole("button", { name: "git.publish.progress.cancel" })).toHaveProperty("disabled", false);
	});

	it("is gone once the publish is no longer present", () => {
		mockPublishProgress.mockReturnValue(atUpload);
		const { container, rerender } = render(status());
		mockPublishProgress.mockReturnValue(idle);

		rerender(status());

		expect(container.childElementCount).toBe(0);
	});
});
