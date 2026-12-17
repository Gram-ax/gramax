import type { JSONContent } from "@tiptap/core";
import getTocItems, { getLevelTocItemsByContent } from "./createTocItems";

describe("getTocItems", () => {
	test("првильно вадает TocItems по levelTocItems", () => {
		const levelTocItems = [
			{ level: 2, url: "", title: "", items: [] },
			{ level: 3, url: "", title: "", items: [] },
			{ level: 2, url: "", title: "", items: [] },
		];

		const testTocItems = [
			{ level: 2, url: "", title: "", items: [{ level: 3, url: "", title: "", items: [] }] },
			{ level: 2, url: "", title: "", items: [] },
		];

		const TocItems = getTocItems(levelTocItems);
		expect(testTocItems).toEqual(TocItems);
	});

	test("првильно вадает2 TocItems по levelTocItems", () => {
		const levelTocItems = [
			{ level: 2, url: "", title: "", items: [] },
			{ level: 3, url: "", title: "", items: [] },
			{ level: 4, url: "", title: "", items: [] },
			{ level: 3, url: "", title: "", items: [] },
			{ level: 4, url: "", title: "", items: [] },
			{ level: 3, url: "", title: "", items: [] },
			{ level: 3, url: "", title: "", items: [] },
			{ level: 2, url: "", title: "", items: [] },
			{ level: 2, url: "", title: "", items: [] },
			{ level: 4, url: "", title: "", items: [] },
		];

		const testTocItems = [
			{
				items: [
					{
						items: [{ items: [], level: 4, title: "", url: "" }],
						level: 3,
						title: "",
						url: "",
					},
					{
						items: [{ items: [], level: 4, title: "", url: "" }],
						level: 3,
						title: "",
						url: "",
					},
					{ items: [], level: 3, title: "", url: "" },
					{ items: [], level: 3, title: "", url: "" },
				],
				level: 2,
				title: "",
				url: "",
			},
			{ items: [], level: 2, title: "", url: "" },
			{
				items: [{ items: [], level: 4, title: "", url: "" }],
				level: 2,
				title: "",
				url: "",
			},
		];

		const TocItems = getTocItems(levelTocItems);
		expect(testTocItems).toEqual(TocItems);
	});

	test("includes headings from a fragment in the reader view", () => {
		const nodes: JSONContent[] = [
			{ type: "Heading", attrs: { level: 2 }, content: [{ type: "text", text: "Article heading" }] },
			{
				type: "fragment",
				attrs: {
					content: [
						{
							type: "Heading",
							attrs: { level: 3, id: "fragment-heading" },
							content: [{ type: "text", text: "Fragment heading" }],
						},
					],
				},
				content: [],
			},
		];

		expect(getTocItems(getLevelTocItemsByContent(nodes))).toEqual([
			{
				level: 2,
				url: "#article-heading",
				title: "Article heading",
				items: [{ level: 3, url: "#fragment-heading", title: "Fragment heading", items: [] }],
			},
		]);
	});

	test("accepts embedded navigation through the generic navigation attribute", () => {
		const nodes: JSONContent[] = [
			{
				type: "AnyExtension",
				attrs: {
					navigation: [
						{
							url: "#group",
							title: "Group",
							items: [{ url: "#operation", title: "Operation", items: [] }],
						},
					],
				},
				content: [],
			},
		];

		expect(getTocItems(getLevelTocItemsByContent(nodes))).toEqual([
			{
				level: 0,
				url: "#group",
				title: "Group",
				items: [{ url: "#operation", title: "Operation", items: [] }],
				isEmbedded: true,
			},
		]);
	});
});
