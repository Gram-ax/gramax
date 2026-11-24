import { replaceIndentedTags } from "./adapter";

const BLOCK_RE = /<block>([\s\S]*?)<\/block>/g;

const expand = (source: string) =>
	replaceIndentedTags(source, BLOCK_RE, async () => "<block>\nfirst\n  second\n</block>");

const captureBody = async (source: string) => {
	let body = "";
	await replaceIndentedTags(source, BLOCK_RE, async (match) => {
		body = match[1]!;
		return match[0];
	});
	return body;
};

describe("replaceIndentedTags", () => {
	test("writes a block at the top level as the replacement returns it", async () => {
		expect(await expand("text\n\n<block></block>")).toBe("text\n\n<block>\nfirst\n  second\n</block>");
	});

	test("indents the lines of a block to the line it replaces", async () => {
		expect(await expand("  <tab>\n    <block></block>\n  </tab>")).toBe(
			"  <tab>\n    <block>\n    first\n      second\n    </block>\n  </tab>",
		);
	});

	test("indents a block that starts in the middle of an indented line", async () => {
		expect(await expand("    text <block></block> tail")).toBe(
			"    text <block>\n    first\n      second\n    </block> tail",
		);
	});

	test("hands the replacement a block without the indentation of its line", async () => {
		expect(await captureBody("    <block>\n    first\n      second\n    </block>")).toBe("\nfirst\n  second\n");
	});

	test.each([
		["written less indented than its line", "    <block>\nfirst\n  second\n</block>"],
		["partly less indented than its line", "    <block>\n    first\n  second\n    </block>"],
		["with whitespace-only lines", "    <block>\n    first\n  \n      \n    second\n    </block>"],
	])("returns a block %s unchanged when the replacement keeps it", async (_name, source) => {
		expect(await replaceIndentedTags(source, BLOCK_RE, async (match) => match[0])).toBe(source);
	});

	test("keeps the inner indentation of a block written less indented than its line", async () => {
		expect(await captureBody("    <block>\nfirst\n  second\n</block>")).toBe("\nfirst\n  second\n");
	});
});
