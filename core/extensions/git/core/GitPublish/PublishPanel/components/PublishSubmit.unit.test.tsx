/** biome-ignore-all lint/style/useNamingConvention: Jest ES module mock markers */

import { PUBLISH_PROGRESS_DELAY_MS, PublishProgressDelayContext } from "@ext/git/core/GitPublish/useIsLongPublish";
import type { UsePublishProgress } from "@ext/git/core/GitPublish/usePublishProgress";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { MotionGlobalConfig } from "motion/react";
import { publishTransferHint } from "./PublishActionContent";
import { PublishSubmit, type PublishSubmitProps } from "./PublishSubmit";
import { PUBLISH_COMPLETED_HOLD_MS } from "./usePublishActionState";

const mockFetch = jest.fn().mockResolvedValue({ ok: true, json: async () => true });
const mockPublishProgress = jest.fn<UsePublishProgress, [string]>();

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	__esModule: true,
	default: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = { getOperationCancelUrl: (id: string) => `/operations/${id}/cancel` };
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@ext/git/core/GitPublish/usePublishProgress", () => ({
	__esModule: true,
	default: (catalogName: string) => mockPublishProgress(catalogName),
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: unknown) => unknown) => selector({ data: { name: "docs:master" } }),
}));
jest.mock("@ext/localization/locale/translate", () => ({
	__esModule: true,
	default: (key: string, values?: Record<string, string>) => {
		const translations: Record<string, string> = {
			"git.clone.etc.b": "Б",
			"git.clone.etc.kb": "КБ",
			"git.clone.etc.mb": "МБ",
			"git.clone.etc.gb": "ГБ",
			"git.publish.to-publish": "Опубликовать",
			"git.publish.progress.publishing": "Публикуем",
			"git.publish.progress.transfer": `${values?.transferred ?? ""} из ${values?.total ?? ""}`,
			"git.clone.etc.bs": "{bs} Б/с",
			"git.publish.progress.cancel": "Отменить публикацию",
			"git.publish.progress.cancelled": "Публикация отменена",
			"git.publish.progress.cancelled-details": "Изменения не опубликованы",
			"git.publish.progress.completed": "Опубликовано",
		};
		return translations[key] ?? key;
	},
}));

const progress = {
	stage: "Передаём изменения",
	sentBytes: 6_501_171,
	totalBytes: 15_518_925,
	overallPercent: 70,
	speed: "1.8 МБ/с",
	transferred: "6.2 МБ",
	total: "14.8 МБ",
	eta: "≈ 5 с",
	details: "",
};

const storageResponse = {
	stage: "Ответ хранилища",
	sentBytes: 0,
	totalBytes: 0,
	overallPercent: 95,
	speed: "",
	transferred: "",
	total: "",
	eta: "",
	details: "",
};

const idle: UsePublishProgress = {
	isRunning: false,
	progress: null,
	operationId: null,
	status: null,
	cancellable: false,
};
const running: UsePublishProgress = {
	isRunning: true,
	progress,
	operationId: "publish-1",
	status: "running",
	cancellable: true,
};
const completed: UsePublishProgress = {
	isRunning: false,
	progress: null,
	operationId: "publish-1",
	status: "done",
	cancellable: false,
};
const cancelled: UsePublishProgress = {
	isRunning: false,
	progress: null,
	operationId: "publish-1",
	status: "cancelled",
	cancellable: false,
};

const view = (props: Partial<PublishSubmitProps> = {}, progressDelayMs = 0) => (
	<PublishProgressDelayContext.Provider value={progressDelayMs}>
		<TooltipProvider>
			<PublishSubmit
				fileCount={2}
				isDisabled={false}
				isPublishing={false}
				onPublish={jest.fn()}
				totalBytes={18.8 * 1024 * 1024}
				{...props}
			/>
		</TooltipProvider>
	</PublishProgressDelayContext.Provider>
);

const copies = () => screen.getAllByTestId("publish-copy");
const reportedPercent = () =>
	screen.getByTestId("publish-action").querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow");

describe("PublishSubmit", () => {
	beforeAll(() => {
		MotionGlobalConfig.skipAnimations = true;
	});
	afterAll(() => {
		MotionGlobalConfig.skipAnimations = false;
	});

	beforeEach(() => {
		jest.useFakeTimers();
		mockFetch.mockClear();
		mockPublishProgress.mockReturnValue(idle);
	});

	afterEach(() => jest.useRealTimers());

	it("shows the idle publish action before publication", () => {
		render(view());

		const main = screen.getByRole("button", { name: "Опубликовать" });
		const context = screen.getByTestId("publish-context");
		expect(main).toHaveProperty("disabled", false);
		expect(main.getAttribute("data-qa")).toBe("qa-clickable");
		expect(context.querySelector("svg")).not.toBeNull();
		expect(context.textContent).toBe("");
		expect(screen.getByTestId("publish-action").getAttribute("data-phase")).toBe("idle");
		expect(screen.getByTestId("publish-context").getAttribute("aria-hidden")).toBe("true");
		expect(screen.queryByRole("progressbar")).toBeNull();
	});

	it("shows the selected file count in both idle contrast layers", () => {
		render(view({ fileCount: 2 }));

		expect(screen.getAllByText("2")).toHaveLength(2);
		expect(copies()[0].textContent).toBe(copies()[1].textContent);
	});

	it("spins a loader in the button and holds the progress back for the first seconds of a publish", () => {
		mockPublishProgress.mockReturnValue(running);
		render(view({ isDisabled: true, isPublishing: true }, PUBLISH_PROGRESS_DELAY_MS));

		expect(screen.getByRole("button", { name: "Публикуем…" })).toHaveProperty("disabled", true);
		expect(copies()[0].querySelector('[data-visible="true"]')?.textContent).toBe("Публикуем…");
		expect(screen.queryByRole("progressbar")).toBeNull();
		expect(screen.getByTestId("publish-context").getAttribute("aria-hidden")).toBe("true");

		act(() => jest.advanceTimersByTime(PUBLISH_PROGRESS_DELAY_MS));

		expect(screen.getByRole("button", { name: "Публикуем" })).toHaveProperty("disabled", true);
		expect(
			Number(screen.getByRole("progressbar", { name: "Публикуем" }).getAttribute("aria-valuenow")),
		).toBeGreaterThanOrEqual(70);
		expect(screen.getByTestId("publish-context").getAttribute("aria-hidden")).toBe("false");
	});

	it("goes from the loader straight to centered published when the publish ends within the first seconds", () => {
		mockPublishProgress.mockReturnValue(running);
		const rendered = render(view({ isPublishing: true }, PUBLISH_PROGRESS_DELAY_MS));
		mockPublishProgress.mockReturnValue(completed);
		rendered.rerender(view({}, PUBLISH_PROGRESS_DELAY_MS));

		const visibleLayer = copies()[0].querySelector('[data-visible="true"]');
		expect(screen.getByTestId("publish-action").getAttribute("data-phase")).toBe("completed");
		expect(visibleLayer?.textContent).toBe("Опубликовано");
		expect(visibleLayer?.classList.contains("justify-center")).toBe(true);
		expect(visibleLayer?.classList.contains("justify-start")).toBe(false);
		expect(screen.getByTestId("publish-fill").style.transform).toBe("scaleX(1)");
		expect(screen.getByTestId("publish-track").style.opacity).toBe("1");
	});

	it("keeps the left-aligned completed row when a long publish finishes after showing the bar", () => {
		mockPublishProgress.mockReturnValue(running);
		const rendered = render(view({ isPublishing: true }, PUBLISH_PROGRESS_DELAY_MS));
		act(() => jest.advanceTimersByTime(PUBLISH_PROGRESS_DELAY_MS));
		mockPublishProgress.mockReturnValue(completed);
		rendered.rerender(view({}, PUBLISH_PROGRESS_DELAY_MS));

		const visibleLayer = copies()[0].querySelector('[data-visible="true"]');
		expect(screen.getByTestId("publish-action").getAttribute("data-phase")).toBe("completed");
		expect(visibleLayer?.textContent).toBe("Опубликовано100%1.8 МБ/с");
		expect(visibleLayer?.classList.contains("justify-start")).toBe(true);
	});

	it("centers published on a fast publish even after an earlier long publish", () => {
		mockPublishProgress.mockReturnValue(running);
		const rendered = render(view({ isPublishing: true }, PUBLISH_PROGRESS_DELAY_MS));
		act(() => jest.advanceTimersByTime(PUBLISH_PROGRESS_DELAY_MS));
		mockPublishProgress.mockReturnValue(completed);
		rendered.rerender(view({}, PUBLISH_PROGRESS_DELAY_MS));
		mockPublishProgress.mockReturnValue(idle);
		rendered.rerender(view({}, PUBLISH_PROGRESS_DELAY_MS));
		act(() => jest.advanceTimersByTime(PUBLISH_COMPLETED_HOLD_MS));

		mockPublishProgress.mockReturnValue(running);
		rendered.rerender(view({ isPublishing: true }, PUBLISH_PROGRESS_DELAY_MS));
		mockPublishProgress.mockReturnValue(completed);
		rendered.rerender(view({}, PUBLISH_PROGRESS_DELAY_MS));

		const visibleLayer = copies()[0].querySelector('[data-visible="true"]');
		expect(visibleLayer?.textContent).toBe("Опубликовано");
		expect(visibleLayer?.classList.contains("justify-start")).toBe(false);
	});

	it("starts publication from the main button", () => {
		const onPublish = jest.fn();
		const rendered = render(view({ onPublish }));

		fireEvent.click(screen.getByRole("button", { name: "Опубликовать" }));
		rendered.rerender(view({ isDisabled: true, isPublishing: true, onPublish }));

		expect(onPublish).toHaveBeenCalledTimes(1);
		expect(screen.getByTestId("publish-action").getAttribute("data-phase")).toBe("publishing");
		expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("5");
		expect(screen.getByTestId("publish-main")).toHaveProperty("disabled", true);
	});

	it("hides the speed before stage metrics arrive", () => {
		render(view({ isDisabled: true, isPublishing: true }));

		expect(screen.getAllByTestId("publish-copy-transfer").map((line) => line.textContent)).toEqual(["", ""]);
		expect(copies()[0].querySelector('[data-visible="true"]')?.textContent).toBe("Публикуем5%");
	});

	it("shows active transfer inside the button and reveals cancel", () => {
		mockPublishProgress.mockReturnValue(running);
		render(view({ isPublishing: true }));

		const bar = screen.getByRole("progressbar", { name: "Публикуем" });
		expect(bar.getAttribute("aria-valuemin")).toBe("0");
		expect(bar.getAttribute("aria-valuemax")).toBe("100");
		expect(bar.getAttribute("aria-valuenow")).toBe("70");
		expect(screen.getByRole("button", { name: "Отменить публикацию" })).toHaveProperty("disabled", false);
		expect(copies()[0].querySelector('[data-visible="true"]')?.textContent).toBe("Публикуем70%1.8 МБ/с");
	});

	it("starts low while the publication has reported nothing yet", () => {
		mockPublishProgress.mockReturnValue({ ...running, progress: null });
		render(view({ isPublishing: true }));

		expect(reportedPercent()).toBe("5");
	});

	it("keeps the last speed through stages that report none", () => {
		mockPublishProgress.mockReturnValue(running);
		const rendered = render(view({ isPublishing: true }));

		mockPublishProgress.mockReturnValue({ ...running, progress: storageResponse });
		rendered.rerender(view({ isPublishing: true }));

		for (const speed of screen.getAllByTestId("publish-copy-transfer")) expect(speed.textContent).toBe("1.8 МБ/с");
	});

	it("tells the completed percent in the same row when nothing is known about the transfer", () => {
		mockPublishProgress.mockReturnValue(running);
		const rendered = render(view({ isPublishing: true, totalBytes: 0 }));
		mockPublishProgress.mockReturnValue(completed);
		rendered.rerender(view({ totalBytes: 0 }));

		expect(copies()[0].querySelector('[data-visible="true"]')?.textContent).toBe("Опубликовано100%1.8 МБ/с");
	});

	it("hides the speed while nothing is known about the transfer", () => {
		render(view({ isDisabled: true, isPublishing: true, totalBytes: 0 }));

		expect(screen.getAllByTestId("publish-copy-transfer")[0].textContent).toBe("");
		expect(screen.getAllByTestId("publish-copy-transfer")[0].getAttribute("aria-hidden")).toBe("true");
	});

	it("omits speed in the completed bar row when speed was never calculated", () => {
		mockPublishProgress.mockReturnValue({ ...running, progress: storageResponse });
		const rendered = render(view({ isPublishing: true }));
		mockPublishProgress.mockReturnValue(completed);
		rendered.rerender(view());

		expect(copies()[0].querySelector('[data-visible="true"]')?.textContent).toBe("Опубликовано100%");
	});

	it("keeps the last speed in the completed state", () => {
		mockPublishProgress.mockReturnValue(running);
		const rendered = render(view({ isPublishing: true }));
		mockPublishProgress.mockReturnValue({ ...running, progress: storageResponse });
		rendered.rerender(view({ isPublishing: true }));
		mockPublishProgress.mockReturnValue(completed);
		rendered.rerender(view());

		expect(copies()[0].querySelector('[data-visible="true"]')?.textContent).toBe("Опубликовано100%1.8 МБ/с");
	});

	it("tells the volume sent and the time left in the tooltip of the button, not in the button", () => {
		expect(publishTransferHint(progress, 0)).toBe("6.2 из 14.8 МБ · ≈ 5 с");
		expect(publishTransferHint(null, 18.8 * 1024 * 1024)).toBe("0 из 18.8 МБ");
		expect(publishTransferHint({ ...storageResponse, eta: "" }, 0)).toBe("");
	});

	it("forgets the remembered speed once the publication is over", () => {
		mockPublishProgress.mockReturnValue(running);
		const rendered = render(view({ isPublishing: true }));
		mockPublishProgress.mockReturnValue(completed);
		rendered.rerender(view());
		mockPublishProgress.mockReturnValue(idle);
		rendered.rerender(view());
		act(() => jest.advanceTimersByTime(PUBLISH_COMPLETED_HOLD_MS));

		mockPublishProgress.mockReturnValue({ ...running, progress: storageResponse });
		rendered.rerender(view({ isPublishing: true }));

		expect(screen.getAllByTestId("publish-copy-transfer")[0].textContent).toBe("");
	});

	it("keeps stage-only states visible on the overall progress bar", () => {
		mockPublishProgress.mockReturnValue({ ...running, progress: storageResponse });
		render(view({ isPublishing: true }));

		expect(screen.getByRole("progressbar", { name: "Публикуем" }).getAttribute("aria-valuenow")).toBe("95");
		expect(screen.getByTestId("publish-fill").style.transform).toBe("scaleX(0.95)");
		expect(copies()[0].textContent).toContain("95%");
	});

	it("puts the percent right after the stage while the stage reports none", () => {
		mockPublishProgress.mockReturnValue({ ...running, progress: storageResponse });
		render(view({ isPublishing: true }));

		for (const percent of screen.getAllByTestId("publish-copy-percent")) expect(percent.textContent).toBe("95%");
	});

	it("opens the tooltip of the volume only while the progress is shown", () => {
		const rendered = render(view({ isPublishing: true }, 5000));
		expect(screen.getByTestId("publish-hint-area").getAttribute("data-active")).toBe("false");

		act(() => jest.advanceTimersByTime(5000));
		mockPublishProgress.mockReturnValue(running);
		rendered.rerender(view({ isPublishing: true }, 5000));

		expect(screen.getByTestId("publish-hint-area").getAttribute("data-active")).toBe("true");
	});

	it("freezes the current progress in cancelled state and returns to idle after 2.5 seconds", async () => {
		mockPublishProgress.mockReturnValue(running);
		const rendered = render(view({ isPublishing: true }));

		await act(async () => fireEvent.click(screen.getByRole("button", { name: "Отменить публикацию" })));
		expect(screen.getByTestId("publish-action").getAttribute("data-phase")).toBe("publishing");
		expect(screen.getByTestId("publish-context").getAttribute("aria-hidden")).toBe("true");

		mockPublishProgress.mockReturnValue(cancelled);
		rendered.rerender(view());

		expect(mockFetch).toHaveBeenCalledWith("/operations/publish-1/cancel");
		expect(screen.getByTestId("publish-action").getAttribute("data-phase")).toBe("cancelled");
		expect(copies()[0].textContent).toContain("Публикация отменена");
		expect(copies()[0].textContent).toContain("Изменения не опубликованы");
		expect(screen.getByTestId("publish-context").getAttribute("aria-hidden")).toBe("true");

		act(() => jest.advanceTimersByTime(2499));
		expect(screen.getByTestId("publish-action").getAttribute("data-phase")).toBe("cancelled");

		act(() => jest.advanceTimersByTime(1));
		expect(screen.getByTestId("publish-action").getAttribute("data-phase")).toBe("idle");
	});

	it("returns to idle after cancellation even while the cancelled operation still reports progress", async () => {
		mockPublishProgress.mockReturnValue(running);
		const rendered = render(view({ isPublishing: true }));

		await act(async () => fireEvent.click(screen.getByRole("button", { name: "Отменить публикацию" })));
		mockPublishProgress.mockReturnValue(cancelled);
		rendered.rerender(view({ isPublishing: true }));
		expect(screen.getByTestId("publish-action").getAttribute("data-phase")).toBe("cancelled");
		mockPublishProgress.mockReturnValue(running);
		rendered.rerender(view({ isPublishing: true }));

		act(() => jest.advanceTimersByTime(2500));

		expect(screen.getByTestId("publish-action").getAttribute("data-phase")).toBe("idle");
		expect(screen.queryByRole("progressbar")).toBeNull();
	});

	it("does not claim cancellation when the backend did not accept it", async () => {
		mockFetch.mockResolvedValueOnce({ ok: true, json: async () => false });
		mockPublishProgress.mockReturnValue(running);
		render(view({ isPublishing: true }));

		await act(async () => fireEvent.click(screen.getByRole("button", { name: "Отменить публикацию" })));

		expect(screen.getByTestId("publish-action").getAttribute("data-phase")).toBe("publishing");
		expect(screen.getByRole("button", { name: "Отменить публикацию" })).toHaveProperty("disabled", false);
	});

	it("shows a fully filled completed surface with success action before returning to idle", () => {
		mockPublishProgress.mockReturnValue(running);
		const rendered = render(view({ isPublishing: true }));
		mockPublishProgress.mockReturnValue(completed);

		rendered.rerender(view());

		expect(screen.getByTestId("publish-action").getAttribute("data-phase")).toBe("completed");
		expect(reportedPercent()).toBe("100");
		expect(screen.getByTestId("publish-context").getAttribute("aria-hidden")).toBe("true");
		expect(screen.getByTestId("publish-context").querySelector(".lucide-check")).toBeNull();
		expect(screen.getByTestId("publish-main").classList.contains("bg-status-success")).toBe(false);
		expect(copies()[0].textContent).toContain("Опубликовано");
		expect(copies()[0].textContent).not.toContain("git.publish.progress.completed-details");

		mockPublishProgress.mockReturnValue(idle);
		rendered.rerender(view());
		act(() => jest.advanceTimersByTime(PUBLISH_COMPLETED_HOLD_MS - 1));
		expect(screen.getByTestId("publish-action").getAttribute("data-phase")).toBe("completed");

		act(() => jest.advanceTimersByTime(1));
		expect(screen.getByTestId("publish-action").getAttribute("data-phase")).toBe("idle");
		expect(screen.getByTestId("publish-context").getAttribute("aria-hidden")).toBe("true");
	});

	it("keeps the completed phase while its parent holds the successful publication", () => {
		mockPublishProgress.mockReturnValue(running);
		const rendered = render(view({ isPublishing: true }));
		mockPublishProgress.mockReturnValue(completed);

		rendered.rerender(view({ isPublishing: true }));
		act(() => jest.advanceTimersByTime(5000));

		expect(screen.getByTestId("publish-action").getAttribute("data-phase")).toBe("completed");
	});

	it("keeps the action nodes while the contextual button slides in", () => {
		const rendered = render(view());
		const action = screen.getByTestId("publish-action");
		const main = screen.getByTestId("publish-main");
		const context = screen.getByTestId("publish-context");

		mockPublishProgress.mockReturnValue(running);
		rendered.rerender(view({ isPublishing: true }));

		expect(screen.getByTestId("publish-action")).toBe(action);
		expect(screen.getByTestId("publish-main")).toBe(main);
		expect(screen.getByTestId("publish-context")).toBe(context);
		expect(context.parentElement?.parentElement?.parentElement).toBe(action);
	});

	it("offers the cancel button only while the operation can be cancelled", () => {
		mockPublishProgress.mockReturnValue(running);
		const rendered = render(view({ isPublishing: true }));

		const context = screen.getByTestId("publish-context");

		expect(context.getAttribute("aria-hidden")).toBe("false");

		mockPublishProgress.mockReturnValue({ ...running, cancellable: false });
		rendered.rerender(view({ isPublishing: true }));

		expect(context.getAttribute("aria-hidden")).toBe("true");
	});

	it("slides the cancel button in from the right", async () => {
		jest.useRealTimers();
		mockPublishProgress.mockReturnValue({ ...running, cancellable: false });
		const rendered = render(view({ isPublishing: true }));

		const context = screen.getByTestId("publish-context");

		expect(context.getAttribute("aria-hidden")).toBe("true");
		expect(context.parentElement?.style.transform).toBe("translateX(32px)");

		mockPublishProgress.mockReturnValue(running);
		rendered.rerender(view({ isPublishing: true }));

		expect(context.getAttribute("aria-hidden")).toBe("false");
		await waitFor(() => expect(context.parentElement?.style.transform).toBe("translateX(0px)"));
	});

	it("runs the progress fill and the text under the cancel slot as well", () => {
		mockPublishProgress.mockReturnValue(running);
		render(view({ isPublishing: true }));

		const action = screen.getByTestId("publish-action");
		const fill = screen.getByTestId("publish-fill");
		const filled = screen.getByTestId("publish-filled");
		const slot = screen.getByTestId("publish-context").parentElement?.parentElement;

		expect(fill.parentElement?.parentElement).toBe(action);
		expect(filled.parentElement?.parentElement).toBe(action);
		expect(slot?.parentElement).toBe(action);
	});

	it("renders two synchronized text layers for contrast", () => {
		mockPublishProgress.mockReturnValue(running);
		render(view({ isPublishing: true }));

		expect(copies()).toHaveLength(2);
		expect(copies()[0].textContent).toBe(copies()[1].textContent);
		expect(copies()[1].getAttribute("aria-hidden")).toBe("true");
	});

	it("fills the button from the left and splits the text at the same share", () => {
		mockPublishProgress.mockReturnValue(running);
		render(view({ isPublishing: true }));

		const filled = screen.getByTestId("publish-filled");
		const rest = screen.getByTestId("publish-rest");

		expect(screen.getByTestId("publish-fill").style.transform).toBe("scaleX(0.7)");
		expect(filled.style.transform).toBe("translateX(-30%)");
		expect((filled.firstElementChild as HTMLElement).style.transform).toBe("translateX(30%)");
		expect(rest.style.transform).toBe("translateX(70%)");
		expect((rest.firstElementChild as HTMLElement).style.transform).toBe("translateX(-70%)");
	});

	it("keeps the button full of the accent while the loader spins", () => {
		mockPublishProgress.mockReturnValue(running);
		render(view({ isPublishing: true }, 5000));

		expect(screen.getByTestId("publish-fill").style.transform).toBe("scaleX(1)");
		expect(screen.getByTestId("publish-track").style.opacity).toBe("1");
	});

	it("drops the percent to zero at once when the publish is back to idle", () => {
		mockPublishProgress.mockReturnValue(running);
		const rendered = render(view({ isPublishing: true }));
		mockPublishProgress.mockReturnValue(completed);
		rendered.rerender(view());
		mockPublishProgress.mockReturnValue(idle);
		rendered.rerender(view());
		act(() => jest.advanceTimersByTime(PUBLISH_COMPLETED_HOLD_MS));

		expect(screen.getByTestId("publish-action").getAttribute("data-phase")).toBe("idle");
		expect(screen.queryByRole("progressbar")).toBeNull();

		mockPublishProgress.mockReturnValue(running);
		rendered.rerender(view({ isPublishing: true }));
		expect(Number(reportedPercent())).toBeLessThan(100);
	});
});
