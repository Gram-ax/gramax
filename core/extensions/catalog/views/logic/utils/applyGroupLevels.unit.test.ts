import applyGroupLevels from "@ext/catalog/views/logic/utils/applyGroupLevels";
import type { GroupLevel } from "@ext/catalog/views/logic/utils/putArticleIntoGroup";

const level = (id: string, from: string | null, to: string | null): GroupLevel => ({ id, from, to });
const single = () => false;
const many = () => true;

describe("applyGroupLevels", () => {
	it("replaces the value of a single-value property", () => {
		expect(applyGroupLevels([{ id: "status", value: ["wip"] }], [level("status", "wip", "done")], single)).toEqual([
			{ id: "status", value: ["done"] },
		]);
	});

	it("keeps the other values of a multi-value property, so its other groups survive", () => {
		expect(
			applyGroupLevels([{ id: "team", value: ["front", "back"] }], [level("team", "front", "design")], many),
		).toEqual([{ id: "team", value: ["back", "design"] }]);
	});

	it("removes the property when the target group holds articles without a value", () => {
		expect(applyGroupLevels([{ id: "status", value: ["wip"] }], [level("status", "wip", null)], single)).toEqual(
			[],
		);
	});

	it("adds a property the article does not carry yet", () => {
		expect(applyGroupLevels([], [level("status", null, "wip")], single)).toEqual([
			{ id: "status", value: ["wip"] },
		]);
	});

	it("leaves properties the grouping does not name alone", () => {
		expect(
			applyGroupLevels(
				[
					{ id: "status", value: ["wip"] },
					{ id: "owner", value: ["nv"] },
				],
				[level("status", "wip", "done")],
				single,
			),
		).toEqual([
			{ id: "owner", value: ["nv"] },
			{ id: "status", value: ["done"] },
		]);
	});
});
