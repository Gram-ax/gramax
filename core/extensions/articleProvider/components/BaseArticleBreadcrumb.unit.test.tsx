import BaseArticleBreadcrumb from "@ext/articleProvider/components/BaseArticleBreadcrumb";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useFloatingPanelStore } from "@ui-kit/FloatingPanel";
import { TooltipProvider } from "@ui-kit/Tooltip";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

const PANEL_ID = "fragments-library";

const renderBreadcrumb = (onCloseClick = jest.fn()) => {
	render(
		<TooltipProvider>
			<BaseArticleBreadcrumb breadcrumb={{ panelId: PANEL_ID, title: "Fragments" }} onCloseClick={onCloseClick} />
		</TooltipProvider>,
	);
	return { onCloseClick };
};

describe("BaseArticleBreadcrumb", () => {
	beforeEach(() => {
		act(() => {
			useFloatingPanelStore.setState(useFloatingPanelStore.getInitialState(), true);
			useFloatingPanelStore.getState().registerPanel({ id: PANEL_ID, title: "Fragments" });
		});
	});

	afterEach(() => {
		act(() => {
			useFloatingPanelStore.setState(useFloatingPanelStore.getInitialState(), true);
		});
	});

	test("renders the breadcrumb and opens the panel when it is closed", () => {
		renderBreadcrumb();

		const button = screen.getByRole("button", { name: "Fragments" });
		expect(useFloatingPanelStore.getState().panels[PANEL_ID].isOpen).toBe(false);

		fireEvent.click(button);

		expect(useFloatingPanelStore.getState().panels[PANEL_ID].isOpen).toBe(true);
	});

	test("keeps the panel open without reopening it when it is already open", () => {
		act(() => {
			useFloatingPanelStore.getState().registerPanel({ id: "other-panel", title: "Other" });
			useFloatingPanelStore.getState().setIsOpen(PANEL_ID, true);
			useFloatingPanelStore.getState().setIsOpen("other-panel", true);
		});
		const zIndexBefore = useFloatingPanelStore.getState().panels[PANEL_ID].zIndex;

		renderBreadcrumb();
		fireEvent.click(screen.getByRole("button", { name: "Fragments" }));

		const panel = useFloatingPanelStore.getState().panels[PANEL_ID];
		expect(panel.isOpen).toBe(true);
		expect(panel.zIndex).toBe(zIndexBefore);
	});

	test("preserves the position of an already-open panel when mounted", () => {
		const frames: FrameRequestCallback[] = [];
		const rafSpy = jest.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
			frames.push(callback);
			return frames.length;
		});
		try {
			act(() => {
				useFloatingPanelStore.getState().setTransientPosition(PANEL_ID, { x: 24, y: 152 });
				useFloatingPanelStore.getState().setIsOpen(PANEL_ID, true);
			});

			renderBreadcrumb();
			for (const frame of frames) act(() => frame(0));

			expect(useFloatingPanelStore.getState().panels[PANEL_ID].position).toEqual({ x: 24, y: 152 });
		} finally {
			rafSpy.mockRestore();
		}
	});

	test("calls onCloseClick when the close button is clicked", () => {
		const { onCloseClick } = renderBreadcrumb();

		fireEvent.click(screen.getByRole("button", { name: "close" }));

		expect(onCloseClick).toHaveBeenCalledTimes(1);
	});
});
