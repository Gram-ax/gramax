import { orderListWordLayout } from "@ext/markdown/elements/list/word/orderListWordLayout";
import { OrderedListStarts } from "@ext/wordExport/lists/orderedListStarts";

const render = async (attributes: Record<string, unknown>) => {
	const numberings: unknown[] = [];
	const state = {
		renderBlock: async (_tag: unknown, addOptions: { numbering: unknown }) => {
			numberings.push(addOptions.numbering);
			return [];
		},
	};
	const orderedListStarts = new OrderedListStarts();
	const tag = { name: "orderedList", attributes, children: [{ name: "listItem", children: [] }] };
	await orderListWordLayout({ state, tag, addOptions: {}, wordRenderContext: { orderedListStarts } } as never);
	return { numbering: numberings[0] as { reference: string; level: number }, starts: orderedListStarts.entries() };
};

describe("Ordered list Word layout with a start number", () => {
	test("a list started at 7 on level 1 references its own numbering and registers the pair", async () => {
		const { numbering, starts } = await render({ start: 7, depth: 1 });
		expect(numbering).toMatchObject({ reference: "orderedList-7-1", level: 1 });
		expect(starts).toEqual([{ start: 7, level: 1 }]);
	});

	test("a list started at 1 keeps the base reference and registers nothing", async () => {
		const { numbering, starts } = await render({ start: 1, depth: 0 });
		expect(numbering).toMatchObject({ reference: "orderedList", level: 0 });
		expect(starts).toEqual([]);
	});

	test("a start given as a string is read as a number", async () => {
		const { numbering } = await render({ start: "7", depth: 1 });
		expect(numbering).toMatchObject({ reference: "orderedList-7-1" });
	});
});
