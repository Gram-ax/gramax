/** biome-ignore-all lint/correctness/noUndeclaredVariables: generated test file */
/** biome-ignore-all lint/suspicious/noExplicitAny: test mocks */

import { FragmentPaginator } from "@ext/markdown/elements/fragment/print/FragmentPaginator";
import { ListPaginator } from "@ext/markdown/elements/list/print/ListPaginator";
import { NotePaginator } from "@ext/markdown/elements/note/print/NotePaginator";
import { RowPaginator } from "@ext/markdown/elements/table/print/RowPaginator";
import { TablePaginator } from "@ext/markdown/elements/table/print/TablePaginator";
import { TabsPaginator } from "@ext/markdown/elements/tabs/print/TabsPaginator";
import type { NodeDimensions } from "@ext/print/utils/pagination/NodeDimensions";
import Paginator from "@ext/print/utils/pagination/Paginator";
import { AbortController } from "abort-controller";

jest.mock("@ext/print/utils/pagination/abort", () => ({
	throwIfAborted: jest.fn(),
}));

Object.defineProperty(window, "getComputedStyle", {
	value: jest.fn(() => ({
		paddingTop: "0px",
		paddingBottom: "0px",
		marginTop: "0px",
		marginBottom: "0px",
	})),
});

describe("Paginator System", () => {
	let mockNodeDimensions: jest.Mocked<NodeDimensions>;
	let mockControlInfo: any;
	let mockPaginationInfo: any;
	let mockPrintPageInfo: any;
	let abortController: AbortController;
	let mockPaginator: any;

	beforeEach(() => {
		abortController = new AbortController();

		mockNodeDimensions = {
			get: jest.fn(() => ({
				height: 20,
				marginTop: 0,
				marginBottom: 0,
				paddingH: 5,
			})),
			canUpdateAccumulatedHeight: jest.fn(),
			updateAccumulatedHeight: jest.fn(),
			updateAccumulatedHeightNode: jest.fn(() => ({ height: 20, marginBottom: 0 })),
			updateAccumulatedHeightDim: jest.fn(() => ({ height: 20, marginBottom: 0 })),
		} as any;

		mockControlInfo = {
			signal: abortController.signal,
			progress: { increase: jest.fn() },
			yieldTick: jest.fn().mockResolvedValue(undefined),
		};

		mockPaginationInfo = {
			nodeDimension: mockNodeDimensions,
			accumulatedHeight: { height: 0, marginBottom: 0 },
			printHandlers: {
				required: [],
				conditional: [],
			},
		};

		mockPrintPageInfo = {
			usablePageHeight: 100,
		};

		Paginator.controlInfo = mockControlInfo;
		Paginator.paginationInfo = mockPaginationInfo;
		Paginator.printPageInfo = mockPrintPageInfo;

		mockPaginator = Object.create(Paginator.prototype);
		Object.assign(mockPaginator, {
			currentContainer: document.createElement("div"),
			createPage: jest.fn(() => document.createElement("div")),
			getUsableHeight: jest.fn(() => 100),
		});

		jest.clearAllMocks();
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	const createPagedParent = () => {
		const pages = [document.createElement("div")];
		const parent = {
			currentContainer: pages[0],
			headingElements: [],
			createPage: jest.fn(() => {
				const page = document.createElement("div");
				pages.push(page);
				parent.currentContainer = page;
				return page;
			}),
		};
		return { parent, pages };
	};

	describe("TablePaginator", () => {
		it("should create repeatable thead from existing thead", () => {
			const tableWrapper = document.createElement("div");
			const table = document.createElement("table");
			const thead = document.createElement("thead");
			const row = document.createElement("tr");
			const th = document.createElement("th");
			th.textContent = "Header";
			row.appendChild(th);
			thead.appendChild(row);
			table.appendChild(thead);
			tableWrapper.appendChild(table);

			const paginator = new TablePaginator(tableWrapper, {} as any) as any;
			const repeatableThead = paginator.getRepeatableThead();

			expect(repeatableThead).not.toBeNull();
			expect(repeatableThead?.tagName).toBe("THEAD");
			expect(repeatableThead?.querySelector("th")?.textContent).toBe("Header");
			// Every page the header repeats on has to budget for it, and the budget reads this. Without it a
			// real <thead> was reserved as zero and the last row of each page printed past the bottom.
			expect(repeatableThead?.dataset._height).toBe("20");
		});

		it("should create synthetic header from first row when data-header='row'", () => {
			const tableWrapper = document.createElement("div");
			const table = document.createElement("table");
			table.setAttribute("data-header", "row");
			const tbody = document.createElement("tbody");
			const row = document.createElement("tr");
			const td = document.createElement("td");
			td.textContent = "Data";
			row.appendChild(td);
			tbody.appendChild(row);
			tbody.appendChild(row.cloneNode(true));
			table.appendChild(tbody);
			tableWrapper.appendChild(table);

			mockNodeDimensions.get.mockReturnValue({ height: 20, marginTop: 0, marginBottom: 0, paddingH: 0 });

			const paginator = new TablePaginator(tableWrapper, {} as any) as any;
			Paginator.paginationInfo.nodeDimension = mockNodeDimensions;
			const repeatableThead = paginator.getRepeatableThead();

			expect(repeatableThead).not.toBeNull();
			expect(repeatableThead?.dataset._synthesized).toBe("from-first-row");
			expect(repeatableThead?.dataset._height).toBe("20");
		});

		it("should create synthetic header from first row of th cells", () => {
			const tableWrapper = document.createElement("div");
			const table = document.createElement("table");
			const tbody = document.createElement("tbody");
			const row = document.createElement("tr");
			const th = document.createElement("th");
			th.textContent = "Header";
			row.appendChild(th);
			tbody.appendChild(row);
			table.appendChild(tbody);
			tableWrapper.appendChild(table);

			mockNodeDimensions.get.mockReturnValue({ height: 20, marginTop: 0, marginBottom: 0, paddingH: 0 });

			const paginator = new TablePaginator(tableWrapper, {} as any) as any;
			const repeatableThead = paginator.getRepeatableThead();

			expect(repeatableThead).not.toBeNull();
			expect(repeatableThead?.dataset._synthesized).toBe("1");
			expect(repeatableThead?.dataset._height).toBe("20");
		});

		it("should return null when data-header='column'", () => {
			const tableWrapper = document.createElement("div");
			const table = document.createElement("table");
			table.setAttribute("data-header", "column");
			tableWrapper.appendChild(table);

			const paginator = new TablePaginator(tableWrapper, {} as any) as any;
			const repeatableThead = paginator.getRepeatableThead();

			expect(repeatableThead).toBeNull();
		});

		it("should collect body rows excluding synthetic headers", () => {
			const table = document.createElement("table");
			const tbody = document.createElement("tbody");

			const headerRow = document.createElement("tr");
			const th = document.createElement("th");
			th.textContent = "Header";
			headerRow.appendChild(th);
			tbody.appendChild(headerRow);

			const dataRow = document.createElement("tr");
			const td = document.createElement("td");
			td.textContent = "Data";
			dataRow.appendChild(td);
			tbody.appendChild(dataRow);

			table.appendChild(tbody);
			const tableWrapper = document.createElement("div");
			tableWrapper.appendChild(table);

			const paginator = new TablePaginator(tableWrapper, mockPaginator) as any;

			const mockThead = document.createElement("thead");
			const theadRow = document.createElement("tr");
			mockThead.appendChild(theadRow);
			mockThead.dataset._synthesized = "from-first-row";
			paginator.repeatThead = mockThead;

			const bodyRows = paginator.collectBodyRows();

			expect(bodyRows).toHaveLength(1);
			expect(bodyRows[0]).toBe(dataRow);
		});

		it("should clone table shell with colgroup and thead", () => {
			const tableWrapper = document.createElement("div");
			const table = document.createElement("table");
			const colgroup = document.createElement("colgroup");
			const col = document.createElement("col");
			colgroup.appendChild(col);
			table.appendChild(colgroup);

			const thead = document.createElement("thead");
			const row = document.createElement("tr");
			const th = document.createElement("th");
			th.textContent = "Header";
			row.appendChild(th);
			thead.appendChild(row);
			table.appendChild(thead);
			tableWrapper.appendChild(table);

			const paginator = new TablePaginator(tableWrapper, {} as any) as any;
			paginator.repeatThead = thead;

			const { table: clonedTable, tbody } = paginator.cloneTableShell();

			expect(clonedTable.tagName).toBe("TABLE");
			expect(clonedTable.querySelector("colgroup")).not.toBeNull();
			expect(clonedTable.querySelector("thead")).not.toBeNull();
			expect(clonedTable.querySelector("tbody")).toBe(tbody);
		});
	});

	describe("RowPaginator", () => {
		it("should paginate oversized row by creating new rows", async () => {
			const row = document.createElement("tr");
			const cell1 = document.createElement("td");
			cell1.textContent = "Cell 1";
			const cell2 = document.createElement("td");
			cell2.textContent = "Cell 2";
			row.appendChild(cell1);
			row.appendChild(cell2);

			const mockParentPaginator = {
				currentContainer: document.createElement("div"),
				createPage: jest.fn(() => document.createElement("div")),
				getUsableHeight: jest.fn(() => 100),
			};

			mockNodeDimensions.get.mockReturnValue({ height: 20, marginTop: 0, marginBottom: 0, paddingH: 10 });

			const paginator = new RowPaginator(row, mockParentPaginator as any);

			await paginator.paginateNode();

			expect(mockParentPaginator.currentContainer.children).toHaveLength(1);
			expect(mockParentPaginator.currentContainer.children[0].tagName).toBe("TR");
		});

		it("should create new row when splitting cells", () => {
			const row = document.createElement("tr");
			const cell = document.createElement("td");
			cell.textContent = "Test";
			row.appendChild(cell);

			const mockParentPaginator = {
				createPage: jest.fn(() => document.createElement("div")),
			};

			const paginator = new RowPaginator(row, mockParentPaginator as any) as any;
			paginator._rows = [row];
			paginator._rowIndex = 0;
			paginator._cellIndex = 0;
			paginator.currentContainer = cell;
			paginator._currentTr = row;

			const newContainer = paginator.createPage();

			expect(mockParentPaginator.createPage).toHaveBeenCalled();
			expect(paginator._rows).toHaveLength(2);
			expect(newContainer).not.toBeNull();
		});

		it("should calculate usable height accounting for cell padding", () => {
			const row = document.createElement("tr");
			const cell = document.createElement("td");
			row.appendChild(cell);

			const mockParentPaginator = {
				getUsableHeight: jest.fn(() => 100),
			};

			mockNodeDimensions.get.mockReturnValue({ height: 20, marginTop: 0, marginBottom: 0, paddingH: 10 });

			const paginator = new RowPaginator(row, mockParentPaginator as any);
			paginator.currentContainer = cell;

			const usableHeight = paginator.getUsableHeight();

			expect(mockParentPaginator.getUsableHeight).toHaveBeenCalled();
			expect(usableHeight).toBe(90);
		});
	});

	describe("ListPaginator", () => {
		describe("start number of the source list", () => {
			const listOf = (start: string | null, items: string[]) => {
				const ol = document.createElement("ol");
				if (start !== null) ol.setAttribute("start", start);
				for (const text of items) {
					const li = document.createElement("li");
					const p = document.createElement("p");
					p.textContent = text;
					li.appendChild(p);
					ol.appendChild(li);
				}
				return ol;
			};

			const paginateWithBreakBeforeThirdItem = async (ol: HTMLOListElement) => {
				const third = ol.children[2];
				const overflowing = [third, third.firstElementChild];
				mockNodeDimensions.canUpdateAccumulatedHeight.mockImplementation((node) => !overflowing.includes(node));

				await new ListPaginator(ol, mockPaginator).paginateNode();

				expect(mockPaginator.createPage).toHaveBeenCalledTimes(1);
				return {
					firstList: mockPaginator.currentContainer.children[0] as HTMLElement,
					nextList: mockPaginator.createPage.mock.results[0].value.children[0] as HTMLElement,
				};
			};

			it("list started at 7 keeps 7 on the first page and continues at 9 on the next", async () => {
				const { firstList, nextList } = await paginateWithBreakBeforeThirdItem(listOf("7", ["a", "b", "c"]));

				expect(firstList.getAttribute("start")).toBe("7");
				expect(firstList.children).toHaveLength(2);
				expect(nextList.getAttribute("start")).toBe("9");
				expect(nextList.style["counter-reset"]).toBe("listitem 8");
			});

			it("list without a start attribute continues at 3, as before", async () => {
				const { nextList } = await paginateWithBreakBeforeThirdItem(listOf(null, ["a", "b", "c"]));

				expect(nextList.getAttribute("start")).toBe("3");
				expect(nextList.style["counter-reset"]).toBe("listitem 2");
			});
		});

		it("should handle ordered list numbering across pages", async () => {
			const ol = document.createElement("ol");
			const li1 = document.createElement("li");
			li1.textContent = "Item 1";
			const li2 = document.createElement("li");
			li2.textContent = "Item 2";
			ol.appendChild(li1);
			ol.appendChild(li2);

			const listPaginator = new ListPaginator(ol, mockPaginator);

			await listPaginator.paginateNode();

			expect(mockPaginator.currentContainer.children).toHaveLength(1);
		});

		describe("should create new list with correct start number on page break", () => {
			it("without splitting list item", () => {
				const ol = document.createElement("ol");

				const mockParentPaginator = {
					createPage: jest.fn(() => document.createElement("div")),
					currentContainer: {},
				};

				const paginator = new ListPaginator(ol, mockParentPaginator as any) as any;
				paginator._currentStartNumber = 3;
				paginator._listContainer = document.createElement("ol");
				paginator.currentContainer = document.createElement("li");

				paginator.createPage();

				expect(mockParentPaginator.createPage).toHaveBeenCalled();
				const newList = mockParentPaginator.createPage.mock.results[0].value.children[0] as HTMLElement;
				expect(newList.tagName).toBe("OL");
				expect(newList.style["counter-reset"]).toBe("listitem 2");
				expect(newList.getAttribute("start")).toBe("3");
			});

			it("with splitting list item", () => {
				const ol = document.createElement("ol");

				const mockParentPaginator = {
					createPage: jest.fn(() => document.createElement("div")),
					currentContainer: {},
				};

				const paginator = new ListPaginator(ol, mockParentPaginator as any) as any;
				paginator._currentStartNumber = 3;
				paginator._listContainer = document.createElement("ol");
				paginator.currentContainer = document.createElement("li");
				paginator.currentContainer.appendChild(document.createElement("div"));

				paginator.createPage();

				expect(mockParentPaginator.createPage).toHaveBeenCalled();
				const newList = mockParentPaginator.createPage.mock.results[0].value.children[0];
				expect(newList.tagName).toBe("OL");
				expect(newList.getAttribute("start")).toBe("3");
			});
		});

		it("should handle task items correctly", () => {
			const ul = document.createElement("ul");
			const taskItem = document.createElement("li");
			taskItem.classList.add("task-item");
			const checkbox = document.createElement("input");
			checkbox.type = "checkbox";
			const content = document.createElement("span");
			content.textContent = "Task";
			taskItem.appendChild(checkbox);
			taskItem.appendChild(content);
			ul.appendChild(taskItem);

			const paginator = new ListPaginator(ul, {} as any) as any;

			const container = paginator._getContainer(taskItem);

			expect(container).toBe(content);
			expect(paginator._taskItemTemplate).not.toBeNull();
		});
	});

	describe("FragmentPaginator", () => {
		it("should clone fragment element and paginate its content", async () => {
			const fragment = document.createElement("div");
			fragment.classList.add("fragment");

			const fragmentPaginator = new FragmentPaginator(fragment, mockPaginator);

			await fragmentPaginator.paginateNode();

			expect(mockPaginator.currentContainer.children).toHaveLength(1);
			expect(mockPaginator.currentContainer.children[0].classList.contains("fragment")).toBe(true);
		});

		it("should continue the fragment on a new page when its content overflows", async () => {
			const fragment = document.createElement("div");
			fragment.classList.add("fragment");
			const first = document.createElement("p");
			const second = document.createElement("p");
			fragment.append(first, second);
			mockNodeDimensions.canUpdateAccumulatedHeight.mockImplementation((node) => node !== second);
			const { parent, pages } = createPagedParent();

			await new FragmentPaginator(fragment, parent as any).paginateNode();

			expect(pages).toHaveLength(2);
			expect(first.closest(".fragment").parentElement).toBe(pages[0]);
			expect(second.closest(".fragment").parentElement).toBe(pages[1]);
		});
	});

	describe("NotePaginator", () => {
		it("should handle note element with admonition structure", async () => {
			const note = document.createElement("div");
			note.classList.add("admonition");

			const heading = document.createElement("div");
			heading.classList.add("admonition-heading");
			heading.textContent = "Note title";
			note.appendChild(heading);

			const content = document.createElement("div");
			content.classList.add("admonition-content");

			const contentInner = document.createElement("div");
			contentInner.textContent = "Note content";
			content.appendChild(contentInner);
			note.appendChild(content);

			const notePaginator = new NotePaginator(note, mockPaginator);

			await notePaginator.paginateNode();

			expect(mockPaginator.currentContainer.children).toHaveLength(1);
		});

		it("should continue the note on a new page when its content overflows", async () => {
			const note = document.createElement("div");
			note.classList.add("admonition");

			const heading = document.createElement("div");
			heading.classList.add("admonition-heading");
			note.appendChild(heading);

			const content = document.createElement("div");
			content.classList.add("admonition-content");
			const contentInner = document.createElement("div");
			const first = document.createElement("p");
			const second = document.createElement("p");
			contentInner.append(first, second);
			content.appendChild(contentInner);
			note.appendChild(content);

			mockNodeDimensions.canUpdateAccumulatedHeight.mockImplementation((node) => node !== second);
			const { parent, pages } = createPagedParent();

			await new NotePaginator(note, parent as any).paginateNode();

			expect(pages).toHaveLength(2);
			expect(first.closest(".admonition").parentElement).toBe(pages[0]);
			expect(second.closest(".admonition").parentElement).toBe(pages[1]);
		});
	});

	describe("TabsPaginator", () => {
		it("should handle tabs element with proper structure", async () => {
			const tabs = document.createElement("div");

			const tabsContainer = document.createElement("div");
			tabsContainer.classList.add("tabs");
			tabs.appendChild(tabsContainer);

			const tab = document.createElement("div");
			tab.classList.add("tab");
			tabsContainer.appendChild(tab);

			const content = document.createElement("div");
			content.classList.add("content");
			content.textContent = "Tab content";
			tab.appendChild(content);

			const tabsPaginator = new TabsPaginator(tabs, mockPaginator);

			await tabsPaginator.paginateNode();

			expect(mockPaginator.currentContainer.children).toHaveLength(1);
		});

		it("should move a tab that overflows the page to a new page", async () => {
			const tabs = document.createElement("div");
			const tabsContainer = document.createElement("div");
			tabsContainer.classList.add("tabs");
			tabs.appendChild(tabsContainer);

			const createTab = (text: string) => {
				const tab = document.createElement("div");
				tab.classList.add("tab");
				const content = document.createElement("div");
				content.classList.add("content");
				content.textContent = text;
				tab.appendChild(content);
				tabsContainer.appendChild(tab);
				return tab;
			};
			const first = createTab("First tab");
			const second = createTab("Second tab");

			mockNodeDimensions.get.mockImplementation((node) => ({
				height: node === second ? 90 : 20,
				marginTop: 0,
				marginBottom: 0,
				paddingH: 5,
			}));
			mockNodeDimensions.canUpdateAccumulatedHeight.mockReturnValue(true);
			const { parent, pages } = createPagedParent();

			await new TabsPaginator(tabs, parent as any).paginateNode();

			expect(pages).toHaveLength(2);
			expect(pages[0].contains(first)).toBe(true);
			expect(pages[1].querySelector(".tab").textContent).toBe("Second tab");
		});
	});

	describe("Base Paginator Classes", () => {
		it("should handle element fitting logic", () => {
			const node = document.createElement("div");
			const element = document.createElement("p");
			element.textContent = "Test";

			const paginator = new (class extends Paginator {
				paginateNode() {}
				createPage() {
					return document.createElement("div");
				}
				cleanHeadingElementsIfNeed() {
					this.headingElements = [];
				}
			})(node);

			paginator.currentContainer = document.createElement("div");

			mockNodeDimensions.canUpdateAccumulatedHeight.mockReturnValue(true);
			mockNodeDimensions.updateAccumulatedHeightNode.mockReturnValue({ height: 20, marginBottom: 0 });

			const fits = paginator.tryFitElement(element);

			expect(fits).toBe(true);
			expect(paginator.currentContainer.children).toHaveLength(1);
			expect(paginator.currentContainer.children[0]).toBe(element);
		});

		it("should return false when element cannot fit", () => {
			const node = document.createElement("div");
			const element = document.createElement("p");
			element.textContent = "Test";

			const paginator = new (class extends Paginator {
				paginateNode() {}
				createPage() {
					return document.createElement("div");
				}
				cleanHeadingElementsIfNeed() {
					this.headingElements = [];
				}
			})(node);

			paginator.currentContainer = document.createElement("div");

			mockNodeDimensions.canUpdateAccumulatedHeight.mockReturnValue(false);

			const fits = paginator.tryFitElement(element);

			expect(fits).toBe(false);
		});
	});
});
