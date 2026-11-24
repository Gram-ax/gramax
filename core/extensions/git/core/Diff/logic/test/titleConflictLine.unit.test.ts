import DocCreator from "@ext/git/core/Diff/logic/test/utils/DocCreator";
import titleConflictLine from "@ext/git/core/Diff/logic/titleConflictLine";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import { Node } from "prosemirror-model";

const schema = getSchema();
const doc = () => Node.fromJSON(schema, { type: "doc", content: [DocCreator.p("Working with catalogs")] });

describe("titleConflictLine", () => {
	test("says which side has no title, so nothing compares against its label", () => {
		const line = titleConflictLine(doc(), { incoming: undefined, key: "title", mine: "Catalogs" }, null);

		expect(line.conflict.mine.absent).toBe(false);
		expect(line.conflict.incoming.absent).toBe(true);
	});

	test("leaves both sides comparable when each has a title of its own", () => {
		const line = titleConflictLine(doc(), { incoming: "Catalogue", key: "title", mine: "Catalogs" }, null);

		expect(line.conflict.mine.absent).toBe(false);
		expect(line.conflict.incoming.absent).toBe(false);
	});
});
