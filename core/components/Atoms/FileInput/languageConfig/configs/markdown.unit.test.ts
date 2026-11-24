import {
	configureMarkdownLanguage,
	GRAMAX_MARKDOWN_LANGUAGE,
} from "@components/Atoms/FileInput/languageConfig/configs/markdown";

/** The Monarch definition the configurator hands to Monaco. */
const configuredTokenizer = () => {
	let definition: { tokenizer: { root: unknown[]; linecontent: unknown[]; table_header: unknown[] } };
	const registered: string[] = [];
	configureMarkdownLanguage({
		languages: {
			register: ({ id }: { id: string }) => registered.push(id),
			setLanguageConfiguration: () => undefined,
			setMonarchTokensProvider: (_language: string, value: never) => (definition = value),
		},
	} as never);
	return definition.tokenizer;
};

const configuredRules = () => configuredTokenizer().root;

const painted = (rules: unknown[], line: string) =>
	rules.some((rule) => Array.isArray(rule) && rule[0] instanceof RegExp && rule[0].test(line));

describe("Markdown highlighting of a Gramax article", () => {
	test("the dialect is a language of its own, out of reach of the stock grammar", () => {
		let registeredId: string;
		configureMarkdownLanguage({
			languages: {
				register: ({ id }: { id: string }) => (registeredId = id),
				setLanguageConfiguration: () => undefined,
				setMonarchTokensProvider: () => undefined,
			},
		} as never);

		expect(registeredId).toBe(GRAMAX_MARKDOWN_LANGUAGE);
	});

	test("an indented line is no longer read as a code block", () => {
		expect(painted(configuredRules(), "    Текст примечания.")).toBe(false);
	});

	test("the size markup of Gramax is painted as markup, not as the text around it", () => {
		const tokenizer = configuredTokenizer();

		expect(painted(tokenizer.linecontent, "{width=2880px height=1800px}")).toBe(true);
		// A header cell is painted by rules of its own, and the stock one paints the whole cell in one
		// run -- which would swallow the size before the rule above ever saw it. Monarch takes the
		// first rule that matches where it stands, so that run has to stop at the brace.
		expect(painted(tokenizer.table_header, "{width=180px}")).toBe(true);

		const matchAtStart = (rule: unknown) => {
			if (!Array.isArray(rule) || !(rule[0] instanceof RegExp)) return null;
			const match = rule[0].exec("Элемент {width=180px}");
			return match?.index === 0 ? match[0] : null;
		};

		expect(tokenizer.table_header.map(matchAtStart).find(Boolean)).toBe("Элемент ");
	});

	test("headings, lists and fences keep their own rules", () => {
		const rules = configuredRules();

		expect(painted(rules, "# Заголовок")).toBe(true);
		expect(painted(rules, "  - Вложенный пункт")).toBe(true);
		expect(painted(rules, "```ts")).toBe(true);
	});
});
