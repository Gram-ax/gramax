import { AgentFragments, FRAGMENT_STORAGE_TAG_RE } from "./agentFragments";

const tagsIn = (markdown: string) =>
	Array.from(markdown.matchAll(FRAGMENT_STORAGE_TAG_RE), AgentFragments.fromStorageTag);

describe("AgentFragments", () => {
	test("reads the id and the scope of a tag in every syntax", () => {
		expect(tagsIn('[fragment:a]\n<fragment id="b"/>\n<fragment type="workspace" id="c" foo="1" />')).toEqual([
			{ id: "a" },
			{ id: "b" },
			{ id: "c", type: "workspace" },
		]);
	});

	test("names a catalog tag and a tag without a type as the same fragment, and a scope tag as another", () => {
		const key = (markdown: string) => AgentFragments.key(tagsIn(markdown)[0]!);

		expect(key('<fragment id="a" type="catalog" />')).toBe(key("[fragment:a]"));
		expect(key('<fragment id="a" type="workspace" />')).not.toBe(key("[fragment:a]"));
	});

	test("finds the fragment a line of agent markdown belongs to", () => {
		const markdown = 'Текст\n<fragment id="a" title="A" href="docs/@fragments/a">\nвнутри\n</fragment>\nснаружи';

		const lines = AgentFragments.blockLines(markdown);

		expect([1, 2, 3, 4, 5].map((line) => lines.get(line))).toEqual([
			undefined,
			"docs/@fragments/a",
			"docs/@fragments/a",
			"docs/@fragments/a",
			undefined,
		]);
	});
});
