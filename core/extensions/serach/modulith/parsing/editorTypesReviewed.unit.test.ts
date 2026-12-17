/** biome-ignore-all lint/style/useNamingConvention: the keys are the names of the editor's node and mark types */

import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";

/**
 * Every element of the editor, with what its parse for the search reads besides the article's own text and where
 * that read is declared as a dependency (`core/logic/ContentCache/Dependency.ts`). A cached parse is taken while its
 * dependencies hold: a read nobody declared leaves the search with stale text, and nothing tells.
 *
 * A new element fails this test until its author decides what it reads and adds it here. Plugin elements are not
 * listed: the plugins' parse signature is part of the cache recipe. Reads the markdown parse makes whatever the
 * element -- variables (`ParserContext.getProp`), included articles, table schemas (`TableDB`) -- are declared where
 * they happen.
 */
const NOTHING = "";
const NODES: Record<string, string> = {
	doc: NOTHING,
	tab: NOTHING,
	tabs: NOTHING,
	heading: NOTHING,
	paragraph: NOTHING,
	text: NOTHING,
	br: NOTHING,
	horizontal_rule: NOTHING,
	hard_break: NOTHING,
	soft_break: NOTHING,
	table: NOTHING,
	tableCell: NOTHING,
	tableRow: NOTHING,
	table_simple: NOTHING,
	tableBodyRow_simple: NOTHING,
	tableCell_simple: NOTHING,
	tableHeader_simple: NOTHING,
	tableHeaderRow_simple: NOTHING,
	bulletList: NOTHING,
	taskList: NOTHING,
	listItem: NOTHING,
	orderedList: NOTHING,
	openapi: "its spec file; the search skips the element",
	fragment: "the fragment article: fragmentDependency, and the fragment's own dependencies replayed",
	gitConflict: NOTHING,
	gitConflictMineSide: NOTHING,
	gitConflictBaseSide: NOTHING,
	gitConflictIncomingSide: NOTHING,
	diagrams: "the diagram file: fileDependency in readResource; the diagram server's address is in the recipe",
	mermaid: NOTHING,
	"plant-uml": NOTHING,
	bpmn: NOTHING,
	question: NOTHING,
	questionAnswer: NOTHING,
	questionColumn: NOTHING,
	"inline-property": "the article's own properties: part of articleDependency",
	"inline-source-comment": NOTHING,
	"block-property": "the article's own properties: part of articleDependency",
	secret: NOTHING,
	"block-field": NOTHING,
	alert: NOTHING,
	video: "its file; the search skips the element",
	image: "its file; the search skips the element",
	inlineImage: "its file; the search skips the element",
	drawio: "the drawing file: fileDependency in readResource",
	gallery: "its files; the search skips the element",
	icon: NOTHING,
	cut: NOTHING,
	note: NOTHING,
	noteTitle: NOTHING,
	unsupported: NOTHING,
	html: NOTHING,
	"source-comment": NOTHING,
	view: "the catalog's articles; the search skips the element",
	code_block: NOTHING,
	blockquote: NOTHING,
	error: NOTHING,
	answer: NOTHING,
	comment_old: NOTHING,
	inlineHtmlTag: NOTHING,
	blockHtmlTag: NOTHING,
	blockWithInlineHtmlTag: NOTHING,
	selfClosingHtmlTag: NOTHING,
	inlineHtmlTagComponent: NOTHING,
	blockHtmlTagComponent: NOTHING,
	kbd: NOTHING,
	cmd: NOTHING,
	who: NOTHING,
	when: NOTHING,
	module: NOTHING,
	issue: NOTHING,
	see: NOTHING,
	alfa: NOTHING,
	beta: NOTHING,
	property: NOTHING,
	term: "the catalog's terms: a prop dependency in resolveTerm",
	formula: NOTHING,
	formulaBlock: NOTHING,
	include: "the included article: articleDependency in resolveInclude",
	"db-diagram": "table schemas of a DB diagram or table: fileDependency in TableDB",
	"db-table": "table schemas of a DB diagram or table: fileDependency in TableDB",
	"img-h": NOTHING,
	"img-v": NOTHING,
	variable: "the catalog's variables: a prop dependency in resolveVariable",
	annotation: NOTHING,
	markup: NOTHING,
	inlineCut_component: NOTHING,
	scenario: NOTHING,
	step: NOTHING,
	choice: NOTHING,
};
const MARKS: Record<string, string> = {
	color: NOTHING,
	highlight: NOTHING,
	comment: NOTHING,
	link: NOTHING,
	suggestion: NOTHING,
	"fragment-link": "the fragment article: fragmentDependency, and the fragment's own dependencies replayed",
	s: NOTHING,
	em: NOTHING,
	code: NOTHING,
	strong: NOTHING,
	file: "the attachment: listed in the entry's resources, its text parsed by its own hash",
	inlineCut: NOTHING,
};

const unlisted = (names: string[], listed: Record<string, string>) => names.filter((name) => !(name in listed));
const gone = (names: string[], listed: Record<string, string>) => Object.keys(listed).filter((n) => !names.includes(n));

describe("Elements of the editor the search cache was reviewed for", () => {
	const schema = getSchema();

	test("take in every node: a new one says what its parse reads besides the article", () => {
		expect(unlisted(Object.keys(schema.nodes), NODES)).toEqual([]);
		expect(gone(Object.keys(schema.nodes), NODES)).toEqual([]);
	});

	test("take in every mark: a new one says what its parse reads besides the article", () => {
		expect(unlisted(Object.keys(schema.marks), MARKS)).toEqual([]);
		expect(gone(Object.keys(schema.marks), MARKS)).toEqual([]);
	});
});
