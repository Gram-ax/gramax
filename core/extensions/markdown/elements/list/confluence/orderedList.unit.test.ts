import orderedList from "./orderedList";

describe("Confluence import carries the ADF order into start", () => {
	const ctx = {} as never;

	test("order attribute becomes start", async () => {
		const node = await orderedList({ type: "orderedList", attrs: { order: 7 }, content: [] }, ctx);
		expect(node.attrs).toEqual({ start: 7, tight: false });
	});

	test("missing order means 1", async () => {
		const node = await orderedList({ type: "orderedList", content: [] }, ctx);
		expect(node.attrs).toEqual({ start: 1, tight: false });
	});
});
