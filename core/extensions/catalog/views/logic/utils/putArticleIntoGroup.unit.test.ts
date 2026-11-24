import putArticleIntoGroup, { type GroupLevel } from "@ext/catalog/views/logic/utils/putArticleIntoGroup";

const level = (id: string, from: string | null, to: string | null): GroupLevel => ({ id, from, to });

describe("putArticleIntoGroup", () => {
	it("moves one value per grouping level, in order", async () => {
		const calls: unknown[][] = [];
		const move = async (...args: unknown[]) => {
			calls.push(args);
		};

		await putArticleIntoGroup("a.md", [level("status", "wip", "done"), level("team", "front", "back")], move);

		expect(calls).toEqual([
			["a.md", "status", "wip", "done"],
			["a.md", "team", "front", "back"],
		]);
	});

	it("clears the value when the target group holds articles without one", async () => {
		const calls: unknown[][] = [];
		const move = async (...args: unknown[]) => {
			calls.push(args);
		};

		await putArticleIntoGroup("a.md", [level("status", "wip", null)], move);

		expect(calls).toEqual([["a.md", "status", "wip", null]]);
	});

	it("leaves a level the drop did not change alone", async () => {
		const calls: unknown[][] = [];
		const move = async (...args: unknown[]) => {
			calls.push(args);
		};

		await putArticleIntoGroup("a.md", [level("status", "wip", "wip"), level("team", "front", "back")], move);

		expect(calls).toEqual([["a.md", "team", "front", "back"]]);
	});

	it("stops at the first level that fails, so a half-written article is not made worse", async () => {
		const calls: string[] = [];
		const move = async (_path: string, property: string) => {
			calls.push(property);
			if (property === "status") throw new Error("write failed");
		};

		await expect(
			putArticleIntoGroup("a.md", [level("status", "wip", "done"), level("team", "front", "back")], move),
		).rejects.toThrow("write failed");
		expect(calls).toEqual(["status"]);
	});
});
