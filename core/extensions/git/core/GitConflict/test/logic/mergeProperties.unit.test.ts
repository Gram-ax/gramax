import mergeProperties, { catalogKnowsProperty } from "../../logic/mergeProperties";

const knowsEvery = () => true;

describe("mergeProperties", () => {
	test("applies a change only one side made", () => {
		const merged = mergeProperties({ title: "Base" }, { title: "Base" }, { title: "Theirs" }, knowsEvery);

		expect(merged.props).toEqual({ title: "Theirs" });
		expect(merged.disputes).toEqual([]);
	});

	test("applies the same change made on both sides once", () => {
		const merged = mergeProperties({ title: "Base" }, { title: "Same" }, { title: "Same" }, knowsEvery);

		expect(merged.props).toEqual({ title: "Same" });
		expect(merged.disputes).toEqual([]);
	});

	test("disputes a key both sides changed differently", () => {
		const merged = mergeProperties({ title: "Base" }, { title: "Mine" }, { title: "Theirs" }, knowsEvery);

		expect(merged.props).toEqual({ title: "Mine" });
		expect(merged.disputes).toEqual([{ incoming: "Theirs", key: "title", mine: "Mine" }]);
	});

	test("disputes a key one side deleted and the other changed", () => {
		const merged = mergeProperties({ description: "Base" }, {}, { description: "Theirs" }, knowsEvery);

		expect(merged.disputes).toEqual([{ incoming: "Theirs", key: "description", mine: undefined }]);
	});

	test("applies a deletion only one side made", () => {
		const merged = mergeProperties({ description: "Base" }, { description: "Base" }, {}, knowsEvery);

		expect(merged.props).toEqual({});
		expect(merged.disputes).toEqual([]);
	});

	test("unions a list both sides added to", () => {
		const merged = mergeProperties({ tags: ["a"] }, { tags: ["a", "mine"] }, { tags: ["a", "theirs"] }, knowsEvery);

		expect(merged.props).toEqual({ tags: ["a", "mine", "theirs"] });
		expect(merged.disputes).toEqual([]);
		expect(merged.unioned).toEqual(["tags"]);
	});

	test("keeps my `order` without a question when both sides moved the article", () => {
		const merged = mergeProperties({ order: 1 }, { order: 2 }, { order: 3 }, knowsEvery);

		expect(merged.props).toEqual({ order: 2 });
		expect(merged.disputes).toEqual([]);
	});

	test("applies `order` when one side moved the article", () => {
		const merged = mergeProperties({ order: 1 }, { order: 1 }, { order: 3 }, knowsEvery);

		expect(merged.props).toEqual({ order: 3 });
		expect(merged.disputes).toEqual([]);
	});

	test("compares nested values by content, not by identity", () => {
		const base = { properties: [{ name: "status", value: "draft" }] };
		const mine = { properties: [{ name: "status", value: "done" }] };

		const merged = mergeProperties(base, mine, { properties: [{ name: "status", value: "done" }] }, knowsEvery);

		expect(merged.disputes).toEqual([]);
	});

	test("merges catalog properties one by one and disputes only the one both changed", () => {
		const base = { properties: [{ id: "status", value: ["draft"] }] };
		const mine = {
			properties: [
				{ id: "status", value: ["review"] },
				{ id: "release", value: ["december"] },
			],
		};
		const incoming = {
			properties: [
				{ id: "status", value: ["done"] },
				{ id: "owner", value: ["Denis"] },
			],
		};

		const merged = mergeProperties(base, mine, incoming, knowsEvery);

		expect(merged.props.properties).toEqual([
			{ id: "status", value: ["review"] },
			{ id: "release", value: ["december"] },
			{ id: "owner", value: ["Denis"] },
		]);
		expect(merged.disputes).toEqual([{ incoming: ["done"], key: "properties.status", mine: ["review"] }]);
	});

	test("disputes a catalog property one side removed and the other changed", () => {
		const base = { properties: [{ id: "release", value: ["november"] }] };

		const merged = mergeProperties(base, { properties: [{ id: "release", value: ["december"] }] }, {}, knowsEvery);

		expect(merged.disputes).toEqual([{ incoming: undefined, key: "properties.release", mine: ["december"] }]);
	});

	// The app drops on read the value of a property the catalog does not define, so it is no question.
	test("keeps my value of a property the catalog does not define instead of disputing it", () => {
		const base = { properties: [{ id: "Статус", value: ["open"] }] };
		const mine = { properties: [{ id: "Статус", value: ["review"] }] };
		const incoming = { properties: [{ id: "Статус", value: ["done"] }] };

		const merged = mergeProperties(base, mine, incoming, catalogKnowsProperty([{ id: "release" }]));

		expect(merged.disputes).toEqual([]);
		expect(merged.props.properties).toEqual([{ id: "Статус", value: ["review"] }]);
	});
});
