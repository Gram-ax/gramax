import deletionConflictLine from "@ext/git/core/Diff/logic/deletionConflictLine";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";

const schema = getSchema();

const doc = () =>
	schema.nodeFromJSON({
		content: [
			{ content: [{ text: "Title", type: "text" }], type: "paragraph" },
			{ content: [{ text: "Body", type: "text" }], type: "paragraph" },
		],
		type: "doc",
	});

const commit = { authorEmail: "a@b", authorName: "Author", oid: "oid", timestamp: 0 };

describe("deletionConflictLine", () => {
	// The decision covers the article, so the stripe covers it too: the spec asks for a mark that runs
	// the full height rather than one beside a block nobody singled out.
	test("runs the length of the whole document", () => {
		const document = doc();
		const line = deletionConflictLine(document, "incoming", commit);

		expect(line).toMatchObject({
			deletion: "incoming",
			pos: { from: 0, to: document.content.size },
			type: "conflict",
		});
	});

	test("says the article is gone on the incoming side", () => {
		const line = deletionConflictLine(doc(), "incoming", commit);

		expect(line!.conflict.incoming.author).toBe("Author");
		expect(JSON.stringify(line!.conflict.incoming.content)).toContain("Deleted in the repository");
	});

	test("draws nothing while the article stands on both sides", () => {
		expect(deletionConflictLine(doc(), null, commit)).toBeNull();
	});
});

describe("the mirrored case: the article was deleted here", () => {
	test("offers the incoming version beside my deletion", () => {
		const document = doc();
		const line = deletionConflictLine(document, "mine", commit);

		expect(line).toMatchObject({ deletion: "mine", pos: { from: 0, to: document.content.size } });
		expect(JSON.stringify(line!.conflict.mine.content)).toContain("Deleted here");
		expect(JSON.stringify(line!.conflict.incoming.content)).toContain("Body");
		expect(line!.conflict.incoming.author).toBe("Author");
	});
});
