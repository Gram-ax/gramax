import fitPrintTable from "@ext/markdown/elements/table/print/fitPrintTable";

/**
 * jsdom lays nothing out, so every width here is stated rather than measured. That is enough for everything
 * this file is about — the marker, the two markups, what is restored and what is pinned — and deliberately
 * not about geometry, which only a browser can answer and the e2e spec does.
 */
const PORT = 898;

type Built = {
	node: HTMLElement;
	table: HTMLTableElement;
	cells: HTMLElement[];
	cols: HTMLElement[];
	zoom: () => number;
};

/**
 * @param intrinsic the width the table needs when every value breaks only where it has a break
 * @param bare      the markup where `data-component="table"` sits on the table itself (HTMLTable.tsx)
 */
const build = (intrinsic: number, { bare = false, sectionless = false, head = false } = {}): Built => {
	const table = document.createElement("table");
	const colgroup = document.createElement("colgroup");
	const row = document.createElement("tr");
	for (let index = 0; index < 3; index++) {
		const col = document.createElement("col");
		col.style.width = "33%";
		colgroup.appendChild(col);
		const cell = document.createElement("td");
		cell.textContent = `rule_id_${index}`;
		row.appendChild(cell);
	}
	table.appendChild(colgroup);
	// markdown-it's markup: a header row in `thead` over the rows in `tbody`, which is what a spec's description
	// tables come out as.
	if (head) {
		const thead = document.createElement("thead");
		const headRow = document.createElement("tr");
		for (let index = 0; index < 3; index++) headRow.appendChild(document.createElement("th"));
		thead.appendChild(headRow);
		table.appendChild(thead);
	}
	if (sectionless) table.appendChild(row);
	else {
		const body = document.createElement("tbody");
		body.appendChild(row);
		table.appendChild(body);
	}

	const node = bare ? table : document.createElement("div");
	if (!bare) node.appendChild(table);
	node.dataset.component = "table";
	const port = document.createElement("div");
	port.appendChild(node);
	document.body.appendChild(port);

	// jsdom drops `zoom` — it is not in its style declaration and `setProperty` stores nothing — so the scale
	// is caught where it is written instead of where it would land.
	let zoom = 1;
	const setProperty = table.style.setProperty.bind(table.style);
	table.style.setProperty = (name: string, value: string) => {
		if (name === "zoom") zoom = Number.parseFloat(value);
		setProperty(name, value);
	};

	const rect = (width: number) => () => ({ width }) as DOMRect;
	port.getBoundingClientRect = rect(PORT);
	if (!bare) node.getBoundingClientRect = rect(PORT);
	// What a browser does: the table takes its own width times whatever scale is on it.
	table.getBoundingClientRect = () => ({ width: intrinsic * zoom }) as DOMRect;

	return {
		node,
		table,
		cells: [...row.children] as HTMLElement[],
		cols: [...colgroup.children] as HTMLElement[],
		zoom: () => zoom,
	};
};

describe("Fitting a table to the printed page", () => {
	afterEach(() => document.body.replaceChildren());

	it("Pins the columns of a table with a header row as it pins any other", () => {
		const { node, cols } = build(4642, { head: true });

		fitPrintTable(node);

		expect(cols.map((col) => col.style.width)).toEqual(cols.map(() => expect.stringMatching(/px$/)));
	});

	it("Leaves a table that wrapping can still handle exactly as it was", () => {
		const { node, table, cells, cols } = build(400);

		const scaled = fitPrintTable(node);

		expect(scaled).toBe(false);
		expect(table.style.width).toBe("");
		expect(cols.map((col) => col.style.width)).toEqual(["33%", "33%", "33%"]);
		expect(cells.map((cell) => cell.style.wordBreak)).toEqual(["", "", ""]);
		expect(cells.map((cell) => cell.style.overflowWrap)).toEqual(["", "", ""]);
	});

	it("Scales a table that wrapping cannot, and pins what it measured", () => {
		const { node, table, zoom } = build(4642);

		const scaled = fitPrintTable(node);

		expect(scaled).toBe(true);
		expect(zoom()).toBeGreaterThan(0);
		expect(zoom()).toBeLessThan(1);
		// Pinned in pixels, so a fragment cloned onto the next page does not work its own width out again —
		// and pinned to exactly the width at which the table, at its own scale, fills the page.
		expect(table.style.width).toMatch(/px$/);
		expect(Number.parseFloat(table.style.width) * zoom()).toBeCloseTo(PORT, 0);
	});

	it("Never asks for a scale of zero", () => {
		// One cell holding an unbroken token — a JWT, a base64 blob — is a hundred pages wide on its own.
		const { node, zoom } = build(400_000);

		fitPrintTable(node);

		// `zoom: 0` is rejected by browsers and computed back to 1, which would print the table full size and
		// cut it off — the opposite of what asking for a smaller scale meant.
		expect(zoom()).toBeGreaterThan(0);
	});

	it("Fits a table only once, however many passes reach it", () => {
		const { node, zoom } = build(4642);
		expect(fitPrintTable(node)).toBe(true);
		const afterFirst = zoom();

		const again = fitPrintTable(node);

		expect(again).toBe(false);
		expect(zoom()).toBe(afterFirst);
	});

	it("Handles the markup that puts the marker on the table itself", () => {
		const { node, zoom } = build(4642, { bare: true });

		expect(fitPrintTable(node)).toBe(true);
		expect(zoom()).toBeLessThan(1);
	});

	it("Reaches a row that was appended without a section", () => {
		const { node, cells } = build(4642, { sectionless: true });

		fitPrintTable(node);

		// A cell this misses keeps `word-break: break-word`, and a table measured with that on always says
		// it fits — so the widest table in the catalog would print flattened, with nothing to show for it.
		expect(cells.map((cell) => cell.style.overflowWrap)).toEqual(["break-word", "break-word", "break-word"]);
	});
});
