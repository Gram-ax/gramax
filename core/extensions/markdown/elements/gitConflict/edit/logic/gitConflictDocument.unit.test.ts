import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import {
	getGitConflictRegions,
	getIncomingConflictAuthor,
	resolvedGitConflictContent,
} from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

const conflictJson = {
	type: "gitConflict",
	attrs: { raw: "raw conflict" },
	content: [
		{
			type: "gitConflictMineSide",
			attrs: { kind: "mine", label: "HEAD", raw: "Mine text", author: null, date: null },
			content: [paragraph("Mine text")],
		},
		{
			type: "gitConflictIncomingSide",
			attrs: {
				kind: "incoming",
				label: "topic",
				raw: "Incoming text",
				author: "Ekaterina Pavlova",
				date: "2026-09-14T12:00:00.000Z",
			},
			content: [paragraph("Incoming text")],
		},
	],
};

describe("gitConflict document projection", () => {
	const schema = getSchema();
	const doc = schema.nodeFromJSON({ type: "doc", content: [conflictJson, paragraph("After")] });

	test("collects one region for the whole serialized conflict", () => {
		const [region] = getGitConflictRegions(doc);

		expect(region).toMatchObject({
			pos: { from: 0, to: doc.child(0).nodeSize - 1 },
			resolution: null,
			mine: { label: "HEAD", raw: "Mine text" },
			incoming: {
				label: "topic",
				raw: "Incoming text",
				author: "Ekaterina Pavlova",
				date: "2026-09-14T12:00:00.000Z",
			},
		});
	});

	test("does not expose git marker labels as author names", () => {
		expect(getIncomingConflictAuthor({ author: null, label: "Updated upstream" }, "Incoming")).toBe("Incoming");
		expect(
			getIncomingConflictAuthor({ author: null, label: "Updated upstream:nested/dir/article.md" }, "Incoming"),
		).toBe("Incoming");
		expect(getIncomingConflictAuthor({ author: null, label: "topic:dir/article.md" }, "Incoming")).toBe("topic");
		expect(getIncomingConflictAuthor({ author: "Ekaterina Pavlova", label: "Updated upstream" }, "Incoming")).toBe(
			"Ekaterina Pavlova",
		);
	});

	test.each([
		["mine", [paragraph("Mine text")]],
		["incoming", [paragraph("Incoming text")]],
		["mine-incoming", [paragraph("Mine text"), paragraph("Incoming text")]],
		["incoming-mine", [paragraph("Incoming text"), paragraph("Mine text")]],
	] as const)("returns %s content without conflict wrappers", (resolution, expected) => {
		expect(resolvedGitConflictContent(doc.child(0), resolution)).toEqual(expected);
	});
});
