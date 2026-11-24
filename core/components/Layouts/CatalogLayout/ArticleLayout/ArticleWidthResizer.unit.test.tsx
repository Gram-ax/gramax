import { useArticleWidthStore } from "@core-ui/ContextServices/ArticleWidth/ArticleWidthStore";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import ArticleWidthResizer from "./ArticleWidthResizer";
import { ArticleDimensionsContext, createArticleDimensions } from "./useArticleDimensions";

const renderResizer = (available: number) => {
	const dimensions = createArticleDimensions();
	dimensions.setWidth(available);
	return render(
		<TooltipProvider>
			<ArticleDimensionsContext.Provider value={dimensions}>
				<ArticleWidthResizer />
			</ArticleDimensionsContext.Provider>
		</TooltipProvider>,
	);
};

const storedWidth = () => useArticleWidthStore.getState().width;

describe("ArticleWidthResizer", () => {
	// jsdom has no PointerEvent, and useTouchHandler tells mouse from pointer input with `instanceof PointerEvent`.
	const hadPointerEvent = "PointerEvent" in window;
	beforeAll(() => {
		if (!hadPointerEvent) window.PointerEvent = class extends MouseEvent {} as typeof PointerEvent;
	});
	afterAll(() => {
		if (!hadPointerEvent) delete (window as { PointerEvent?: typeof PointerEvent }).PointerEvent;
	});

	beforeEach(() => {
		localStorage.clear();
		useArticleWidthStore.setState({ width: "normal" });
		document.documentElement.style.setProperty("--article-max-width", "780px");
	});

	afterEach(() => {
		document.documentElement.style.removeProperty("--article-max-width");
	});

	it("is absent when there is no room to widen the column", () => {
		renderResizer(780);
		expect(screen.queryByRole("separator")).toBeNull();
	});

	it("reports the column width against the normal column and the free space", () => {
		renderResizer(1900);
		const handle = screen.getByRole("separator");
		expect(handle.getAttribute("aria-valuemin")).toBe("780");
		expect(handle.getAttribute("aria-valuemax")).toBe("1900");
		expect(handle.getAttribute("aria-valuenow")).toBe("780");
	});

	it("toggles between the normal column and the full width on double click", () => {
		renderResizer(1900);
		const handle = screen.getByRole("separator");

		fireEvent.doubleClick(handle);
		expect(storedWidth()).toBe("full");
		expect(handle.getAttribute("aria-valuenow")).toBe("1900");

		fireEvent.doubleClick(handle);
		expect(storedWidth()).toBe("normal");
	});

	it("returns a dragged width to the normal column on double click", () => {
		useArticleWidthStore.setState({ width: 1200 });
		renderResizer(1900);

		fireEvent.doubleClick(screen.getByRole("separator"));
		expect(storedWidth()).toBe("normal");
	});

	it("widens the centred column by twice the pointer travel", () => {
		renderResizer(1900);
		const handle = screen.getByRole("separator");

		fireEvent.mouseDown(handle, { clientX: 100, button: 0 });
		act(() => {
			fireEvent.mouseMove(document, { clientX: 160 });
		});
		fireEvent.mouseUp(document, { clientX: 160 });

		expect(storedWidth()).toBe(900);
	});

	it("never drags the column narrower than normal", () => {
		useArticleWidthStore.setState({ width: 1000 });
		renderResizer(1900);
		const handle = screen.getByRole("separator");

		fireEvent.mouseDown(handle, { clientX: 500, button: 0 });
		act(() => {
			fireEvent.mouseMove(document, { clientX: 100 });
		});
		fireEvent.mouseUp(document, { clientX: 100 });

		expect(storedWidth()).toBe("normal");
	});

	it("follows the keyboard", () => {
		renderResizer(1900);
		const handle = screen.getByRole("separator");

		fireEvent.keyDown(handle, { key: "ArrowRight" });
		expect(storedWidth()).toBe(820);

		fireEvent.keyDown(handle, { key: "End" });
		expect(storedWidth()).toBe("full");

		fireEvent.keyDown(handle, { key: "Home" });
		expect(storedWidth()).toBe("normal");

		fireEvent.keyDown(handle, { key: "Enter" });
		expect(storedWidth()).toBe("full");
	});
});
