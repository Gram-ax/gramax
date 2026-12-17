import { renderHook } from "@testing-library/react";
import useStickyTableHeader, { TOP_PADDING } from "./useStickyTableHeader";

const mockApply = jest.fn();
const mockReset = jest.fn();

jest.mock("./useStickyTableStyles", () => ({
	...jest.requireActual("./useStickyTableStyles"),
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => ({ applyStickyHeaderStyles: mockApply, resetStickyHeaderStyles: mockReset }),
}));

const rect = (top: number, height: number): DOMRect => ({
	top,
	bottom: top + height,
	left: 0,
	right: 300,
	width: 300,
	height,
	x: 0,
	y: top,
	toJSON: () => ({}),
});

const createStickyHarness = (opts: {
	clientHeight?: number;
	scrollHeight?: number;
	borderWidth?: string;
	bodyRowCount: number;
}) => {
	const { clientHeight = 800, scrollHeight = 2000, borderWidth = "1.25px", bodyRowCount } = opts;

	const scroller = document.createElement("div");
	scroller.dataset.stickyTestScroller = "";
	scroller.style.overflowY = "auto";
	Object.defineProperty(scroller, "clientHeight", { value: clientHeight, configurable: true });
	Object.defineProperty(scroller, "scrollHeight", { value: scrollHeight, configurable: true });
	scroller.getBoundingClientRect = () => rect(0, clientHeight);

	const wrapper = document.createElement("div");
	const table = document.createElement("table");
	const tbody = document.createElement("tbody");

	const headerRow = document.createElement("tr");
	const headerCell = document.createElement("td");
	headerCell.textContent = "Header";
	if (borderWidth) {
		headerCell.style.borderTopWidth = borderWidth;
		headerCell.style.borderBottomWidth = borderWidth;
	}
	headerRow.appendChild(headerCell);
	tbody.appendChild(headerRow);

	const bodyRows: HTMLTableRowElement[] = [];
	for (let i = 0; i < bodyRowCount; i++) {
		const row = document.createElement("tr");
		const cell = document.createElement("td");
		cell.textContent = `Row ${i + 1}`;
		row.appendChild(cell);
		tbody.appendChild(row);
		bodyRows.push(row);
	}

	table.appendChild(tbody);
	wrapper.appendChild(table);
	scroller.appendChild(wrapper);
	document.body.appendChild(scroller);

	return { scroller, wrapper, table, headerRow, bodyRows };
};

describe("useStickyTableHeader", () => {
	const originalResizeObserver = global.ResizeObserver;
	const originalRequestAnimationFrame = global.requestAnimationFrame;
	const originalCancelAnimationFrame = global.cancelAnimationFrame;

	let pendingRafs: FrameRequestCallback[] = [];

	const flushAnimationFrame = () => {
		const callbacks = pendingRafs;
		pendingRafs = [];
		for (const cb of callbacks) cb(0);
	};

	beforeEach(() => {
		mockApply.mockClear();
		mockReset.mockClear();
		pendingRafs = [];
		global.ResizeObserver = jest.fn().mockImplementation(() => ({
			observe: jest.fn(),
			disconnect: jest.fn(),
		}));
		global.requestAnimationFrame = jest.fn((cb: FrameRequestCallback) => {
			pendingRafs.push(cb);
			return pendingRafs.length;
		});
		global.cancelAnimationFrame = jest.fn();
	});

	afterEach(() => {
		global.ResizeObserver = originalResizeObserver;
		global.requestAnimationFrame = originalRequestAnimationFrame;
		global.cancelAnimationFrame = originalCancelAnimationFrame;
		document.querySelector("[data-sticky-test-scroller]")?.remove();
	});

	it("excludes header row from bottom calculation on a 4-row tall table when jumping past the midpoint", () => {
		const { scroller, wrapper, table, headerRow, bodyRows } = createStickyHarness({
			clientHeight: 800,
			bodyRowCount: 3,
			borderWidth: "1.25px",
		});

		const setFrameGeometry = (scrollOffset: number, stuck: boolean) => {
			// Body rows start at offset 60 in table flow (250 + 350 + 280 = 880).
			const rowTops = [60, 310, 660];
			const rowHeights = [250, 350, 280];

			if (stuck) {
				table.getBoundingClientRect = () => rect(60 - scrollOffset, 880);
				headerRow.getBoundingClientRect = () => rect(0, 60 + 2.5 + TOP_PADDING);
			} else {
				table.getBoundingClientRect = () => rect(-scrollOffset, 940);
				headerRow.getBoundingClientRect = () => rect(-scrollOffset, 60);
			}

			bodyRows.forEach((row, i) => {
				row.getBoundingClientRect = () => rect(rowTops[i] - scrollOffset, rowHeights[i]);
			});
		};

		// Frame 1: scrolled 300px into the 4-row table; header sticks at top = 0.
		setFrameGeometry(300, false);

		const { unmount } = renderHook(() =>
			useStickyTableHeader({
				enableStickyRow: true,
				enableStickyCol: false,
				gridColumns: {},
				tableRef: { current: table },
				stickyTableWrapperRef: { current: wrapper },
				topShadowContainerRef: { current: null },
			}),
		);

		expect(mockApply).toHaveBeenCalledTimes(1);
		expect(mockApply).toHaveBeenLastCalledWith(expect.objectContaining({ top: 0 }));

		// Frame 2: header is now fixed at top = 0, scroll jumps to 580 so lastRow.bottom = 360 (40px above midpoint 400).
		// Buggy selector includes headerRow (top = 0), clamping top to -60 and keeping the header stuck half-clipped.
		mockApply.mockClear();
		mockReset.mockClear();
		setFrameGeometry(580, true);
		scroller.dispatchEvent(new Event("scroll"));
		flushAnimationFrame();

		expect(mockApply).not.toHaveBeenCalled();
		expect(mockReset).toHaveBeenCalledTimes(1);
		unmount();
	});

	it("slides cleanly through TOP_PADDING on unstick and re-stick instead of snapping off early", () => {
		const { scroller, wrapper, table, headerRow, bodyRows } = createStickyHarness({
			clientHeight: 800,
			bodyRowCount: 6,
			borderWidth: "1.25px",
		});

		const setScroll = (lastRowBottom: number, stuck: boolean, currentTop = 0) => {
			const headerHeight = 60;
			const borderHeight = 2.5;
			const bodyHeight = 1200;
			const firstBodyTop = lastRowBottom - bodyHeight;

			table.getBoundingClientRect = () =>
				stuck ? rect(firstBodyTop, bodyHeight) : rect(firstBodyTop - headerHeight, bodyHeight + headerHeight);
			headerRow.getBoundingClientRect = () =>
				stuck
					? rect(currentTop, headerHeight + borderHeight + TOP_PADDING)
					: rect(firstBodyTop - headerHeight, headerHeight);

			bodyRows.forEach((row, i) => {
				row.getBoundingClientRect = () => rect(firstBodyTop + i * 200, 200);
			});
		};

		// Mount in the stuck region (lastRowBottom = 460 -> top = 0).
		setScroll(460, false);

		const { unmount } = renderHook(() =>
			useStickyTableHeader({
				enableStickyRow: true,
				enableStickyCol: false,
				gridColumns: {},
				tableRef: { current: table },
				stickyTableWrapperRef: { current: wrapper },
				topShadowContainerRef: { current: null },
			}),
		);

		expect(mockApply).toHaveBeenLastCalledWith(expect.objectContaining({ top: 0 }));

		// Scroll down so lastRowBottom = 390 -> top = -70 (12.5px of header still visible below scroller top).
		mockApply.mockClear();
		mockReset.mockClear();
		setScroll(390, true, 0);
		scroller.dispatchEvent(new Event("scroll"));
		flushAnimationFrame();

		expect(mockApply).toHaveBeenLastCalledWith(expect.objectContaining({ top: -70 }));
		expect(mockReset).not.toHaveBeenCalled();

		// Scroll past full stuck header height (lastRowBottom = 375 -> top = -85 <= -83.5): unsticks.
		mockApply.mockClear();
		mockReset.mockClear();
		setScroll(375, true, -70);
		scroller.dispatchEvent(new Event("scroll"));
		flushAnimationFrame();

		expect(mockApply).not.toHaveBeenCalled();
		expect(mockReset).toHaveBeenCalledTimes(1);

		// Scroll back up slightly (lastRowBottom = 380 -> top = -80 > -83.5): re-sticks smoothly near top edge.
		mockApply.mockClear();
		mockReset.mockClear();
		setScroll(380, false);
		scroller.dispatchEvent(new Event("scroll"));
		flushAnimationFrame();

		expect(mockApply).toHaveBeenLastCalledWith(expect.objectContaining({ top: -80 }));
		expect(mockReset).not.toHaveBeenCalled();
		unmount();
	});

	it("tracks the first body row on a short <= 5 row table shorter than half the viewport and handles empty borders", () => {
		const { scroller, wrapper, table, headerRow, bodyRows } = createStickyHarness({
			clientHeight: 800,
			bodyRowCount: 3,
			borderWidth: "",
		});

		// Table total height: header 50 + 3 body rows * 60 = 230 (< 400).
		const setShortOffset = (tbodyTop: number, stuck: boolean, currentTop = 0) => {
			table.getBoundingClientRect = () => (stuck ? rect(tbodyTop + 50, 180) : rect(tbodyTop, 230));
			headerRow.getBoundingClientRect = () => (stuck ? rect(currentTop, 50 + TOP_PADDING) : rect(tbodyTop, 50));
			bodyRows[0].getBoundingClientRect = () => rect(tbodyTop + 50, 60);
			bodyRows[1].getBoundingClientRect = () => rect(tbodyTop + 110, 60);
			bodyRows[2].getBoundingClientRect = () => rect(tbodyTop + 170, 60);
		};

		// Mount at tbodyTop = 0: bodyRows[0].top = 50 -> top = 0.
		setShortOffset(0, false);

		const { unmount } = renderHook(() =>
			useStickyTableHeader({
				enableStickyRow: true,
				enableStickyCol: false,
				gridColumns: {},
				tableRef: { current: table },
				stickyTableWrapperRef: { current: wrapper },
				topShadowContainerRef: { current: null },
			}),
		);

		expect(mockApply).toHaveBeenLastCalledWith(expect.objectContaining({ top: 0 }));

		// Scroll down 30px (tbodyTop = -30 -> bodyRows[0].top = 20 -> top = -30).
		// With empty borders (NaN before guard), headerRectHeight became NaN on frame 2.
		mockApply.mockClear();
		mockReset.mockClear();
		setShortOffset(-30, true, 0);
		scroller.dispatchEvent(new Event("scroll"));
		flushAnimationFrame();

		expect(mockApply).toHaveBeenLastCalledWith(expect.objectContaining({ top: -30 }));
		expect(mockReset).not.toHaveBeenCalled();

		// Scroll down further to tbodyTop = -60 -> bodyRows[0].top = -10 -> top = -60 (still visible for 10px).
		mockApply.mockClear();
		mockReset.mockClear();
		setShortOffset(-60, true, -30);
		scroller.dispatchEvent(new Event("scroll"));
		flushAnimationFrame();

		expect(mockApply).toHaveBeenLastCalledWith(expect.objectContaining({ top: -60 }));
		expect(mockReset).not.toHaveBeenCalled();
		unmount();
	});

	it("does not stick a single-row table with no body rows", () => {
		const { wrapper, table, headerRow } = createStickyHarness({
			clientHeight: 800,
			bodyRowCount: 0,
		});

		table.getBoundingClientRect = () => rect(-10, 50);
		headerRow.getBoundingClientRect = () => rect(-10, 50);

		const { unmount } = renderHook(() =>
			useStickyTableHeader({
				enableStickyRow: true,
				enableStickyCol: false,
				gridColumns: {},
				tableRef: { current: table },
				stickyTableWrapperRef: { current: wrapper },
				topShadowContainerRef: { current: null },
			}),
		);

		expect(mockApply).not.toHaveBeenCalled();
		expect(mockReset).toHaveBeenCalled();
		unmount();
	});

	it("uses the 5th-from-last body row on tables with more than 5 rows", () => {
		const { scroller, wrapper, table, headerRow, bodyRows } = createStickyHarness({
			clientHeight: 800,
			bodyRowCount: 8,
		});

		// Total height: header 50 + 8 body rows * 50 = 450. Last 5 body rows = 250 (< clientHeight / 2 = 400).
		const setOffset = (scrollOffset: number, stuck: boolean, currentTop = 0) => {
			table.getBoundingClientRect = () => (stuck ? rect(50 - scrollOffset, 400) : rect(-scrollOffset, 450));
			headerRow.getBoundingClientRect = () =>
				stuck ? rect(currentTop, 50 + 2.5 + TOP_PADDING) : rect(-scrollOffset, 50);
			bodyRows.forEach((row, i) => {
				row.getBoundingClientRect = () => rect(50 + i * 50 - scrollOffset, 50);
			});
		};

		// Mount at scrollOffset = 10 -> tbodyTop = -10, bodyRows[3].top = 190 -> top = 0.
		setOffset(10, false);

		const { unmount } = renderHook(() =>
			useStickyTableHeader({
				enableStickyRow: true,
				enableStickyCol: false,
				gridColumns: {},
				tableRef: { current: table },
				stickyTableWrapperRef: { current: wrapper },
				topShadowContainerRef: { current: null },
			}),
		);

		expect(mockApply).toHaveBeenLastCalledWith(expect.objectContaining({ top: 0 }));

		// At scrollOffset = 180: bodyRows[3] (5th from last) has top = 200 - 180 = 20; lastRow.bottom = 450 - 180 = 270.
		// A = 270 - 400 = -130, so firstRowRect.top = 20 wins and sets top = 20 - 50 = -30.
		mockApply.mockClear();
		setOffset(180, true);
		scroller.dispatchEvent(new Event("scroll"));
		flushAnimationFrame();

		expect(mockApply).toHaveBeenLastCalledWith(expect.objectContaining({ top: -30 }));
		unmount();
	});

	it("ignores rows from a nested table when measuring the outer table", () => {
		const { scroller, wrapper, table, headerRow, bodyRows } = createStickyHarness({
			clientHeight: 800,
			bodyRowCount: 1,
		});

		const nestedTable = document.createElement("table");
		const nestedTbody = document.createElement("tbody");
		for (let i = 0; i < 4; i++) {
			const nestedRow = document.createElement("tr");
			const nestedCell = document.createElement("td");
			nestedCell.textContent = `Nested ${i}`;
			nestedRow.getBoundingClientRect = () => rect(900 + i * 50, 50);
			nestedRow.appendChild(nestedCell);
			nestedTbody.appendChild(nestedRow);
		}
		nestedTable.appendChild(nestedTbody);
		bodyRows[0].cells[0].appendChild(nestedTable);

		const setOffset = (scrollOffset: number, stuck: boolean) => {
			table.getBoundingClientRect = () => (stuck ? rect(60 - scrollOffset, 500) : rect(-scrollOffset, 560));
			headerRow.getBoundingClientRect = () => (stuck ? rect(0, 60 + 2.5 + TOP_PADDING) : rect(-scrollOffset, 60));
			bodyRows[0].getBoundingClientRect = () => rect(60 - scrollOffset, 500);
		};

		// Mount at scrollOffset = 50 -> outer body row bottom = 510 -> top = 0.
		setOffset(50, false);

		const { unmount } = renderHook(() =>
			useStickyTableHeader({
				enableStickyRow: true,
				enableStickyCol: false,
				gridColumns: {},
				tableRef: { current: table },
				stickyTableWrapperRef: { current: wrapper },
				topShadowContainerRef: { current: null },
			}),
		);

		expect(mockApply).toHaveBeenLastCalledWith(expect.objectContaining({ top: 0 }));

		// Jump scroll to 180 -> outer body row bottom = 380 -> A = -20, outer body row top = -120 -> top = -80.
		// Nested table rows stay at bottom = 1100 and must not keep the outer header stuck at top = 0.
		mockApply.mockClear();
		setOffset(180, true);
		scroller.dispatchEvent(new Event("scroll"));
		flushAnimationFrame();

		expect(mockApply).toHaveBeenLastCalledWith(expect.objectContaining({ top: -80 }));
		unmount();
	});
});
