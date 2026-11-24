import { Tokenizer } from "@ext/markdown/core/render/logic/Markdoc";
import type MarkdownIt from "markdown-it";

describe("allowNonAdvancingBlockRules", () => {
	test("a tokenizer reads by its own block rules, not by those of a tokenizer set up after it", () => {
		const reader = new Tokenizer({ linkify: false });
		const other = new Tokenizer({ linkify: false });
		other.use((md: MarkdownIt) => {
			md.block.ruler.before("paragraph", "bang", (state, startLine, _endLine, silent) => {
				if (state.src.slice(state.bMarks[startLine], state.eMarks[startLine]) !== "!!!") return false;
				if (!silent) state.push("bang", "", 0);
				state.line = startLine + 1;
				return true;
			});
		});

		expect(other.tokenize("!!!").map((token) => token.type)).toEqual(["bang"]);
		expect(reader.tokenize("!!!").map((token) => token.type)).toEqual([
			"paragraph_open",
			"inline",
			"paragraph_close",
		]);
	});
});
