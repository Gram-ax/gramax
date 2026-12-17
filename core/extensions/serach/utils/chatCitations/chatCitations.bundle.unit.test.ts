/**
 * `Markdoc/index.ts` builds `new Tokenizer({ linkify: true })` at module scope, and that side effect is why
 * tree-shaking cannot drop it: importing anything by value from that barrel pulls in markdown-it, the
 * parser, the schema, the tags and the validator.
 *
 * It matters in this file because `chatCitations` sits on the portal's eager path —
 * `DocportalPage → TopMenuSearch → Search → chatCitations` — while `SimpleMarkdownParser` loads Markdoc with
 * `await import` on purpose. A single value import undid that intent for this module: bundling it alone
 * pulled 1897 modules and 1.78 MB; built on JSONContent it needs no Markdoc module at all.
 *
 * This module only. The barrel still reaches the portal by another road entirely — `Search` → the modal
 * service → `AppSettingsEditor` → `getExtensions` → `Parser` — which is the whole editor arriving with the
 * settings dialog, and a far bigger thing to unpick than one import. What this test guards is that the road
 * closed here stays closed: re-adding a value import fails the suite instead of quietly growing the bundle.
 */
jest.mock("@ext/markdown/core/render/logic/Markdoc", () => {
	throw new Error("chatCitations must not load the Markdoc barrel");
});

import { makeCitationPlaceholder } from "@ext/serach/types";
import chatCitations from "./chatCitations";

describe("chatCitations bundle cost", () => {
	it("builds a citation node without loading the Markdoc barrel", () => {
		const placeholder = makeCitationPlaceholder(1, "catalog/article-1", "./article-1.md");

		const transformed = chatCitations({
			type: "p",
			content: [{ type: "text", text: `before ${placeholder} after` }],
		});

		expect(transformed.content).toHaveLength(3);
		expect(transformed.content[1].type).toBe("ChatLink");
	});
});
