import { createPrivateParserContext } from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import { encodeCommentText } from "@ext/markdown/elements/sourceComment/logic/commentText";
import getTagElementRenderModels from "../../render/logic/getRenderElements/getTagElementRenderModels";
import { getParserTestData } from "../test/getParserTestData";
import MdParser from "./MdParser";

const getMdParser = async () => {
	const args = await getParserTestData();
	return new MdParser({ tags: getTagElementRenderModels(createPrivateParserContext(args.parseContext)) });
};

describe("MdParser корректно парсит", () => {
	test("тег DocReader в тег Markdoc", async () => {
		const mdParser = await getMdParser();

		const str = "[test:text1:text2]";
		const parsedStr = `{%test attr1="text1" attr2="text2" /%}`;
		mdParser.use({
			render: "Test",
			attributes: {
				attr1: { type: String },
				attr2: { type: String },
			},
		});

		const testParseStr = mdParser.preParse(str);

		expect(testParseStr).toEqual(parsedStr);
	});

	describe("Br в тег Markdoc", () => {
		test("квадртаный", async () => {
			const mdParser = await getMdParser();
			const str = "[br]";
			const parsedStr = `{%br  /%}`;
			mdParser.use({
				render: "Br",
			});

			const testParseStr = mdParser.preParse(str);

			expect(testParseStr).toEqual(parsedStr);
		});

		describe("video", () => {
			test("путь до SharePoint", async () => {
				const mdParser = await getMdParser();
				const str = "[video:videopath/deep/deeper.mp4:videoTitle]";
				const testParseStr = mdParser.preParse(str);

				expect(testParseStr).toEqual(`{%video path="videopath/deep/deeper.mp4" title="videoTitle" /%}`);
			});

			test("http ссылка", async () => {
				const mdParser = await getMdParser();
				const str = "[video:http://example/video/1.mp4:videoTitle]";
				const testParseStr = mdParser.preParse(str);

				expect(testParseStr).toEqual(`{%video path="http://example/video/1.mp4" title="videoTitle" /%}`);
			});

			test("код в названии сохраняет слово undefined", async () => {
				const mdParser = await getMdParser();
				const testParseStr = mdParser.preParse("[video:http://example/video/1.mp4:`undefined`]");

				expect(testParseStr).toEqual(`{%video path="http://example/video/1.mp4" title="\`undefined\`" /%}`);
			});
		});

		describe("Br", () => {
			const parsedStr = `{%br  /%}`;

			test("квадртаный", async () => {
				const mdParser = await getMdParser();
				const str = "[br]";
				mdParser.use({
					render: "Br",
				});

				const testParseStr = mdParser.preParse(str);

				expect(testParseStr).toEqual(parsedStr);
			});

			test("угловой", async () => {
				const mdParser = await getMdParser();
				const str = "<br>";
				mdParser.use({
					render: "Br",
				});

				const testParseStr = mdParser.preParse(str);

				expect(testParseStr).toEqual(parsedStr);
			});
		});

		describe("тире", () => {
			const str = `-- --- d--- \\--  --d d--d d-- \n-- \n\\--`;
			const parsedStr = `— --- d--- \\--  —d d—d d— \n— \n\\--`;
			test("preParse", async () => {
				const mdParser = await getMdParser();
				const testParseStr = mdParser.preParse(str);

				expect(testParseStr).toEqual(parsedStr);
			});

			test("backParse", async () => {
				const mdParser = await getMdParser();
				const testParseStr = mdParser.backParse(parsedStr);

				expect(testParseStr).toEqual(str);
			});
		});

		test("include", async () => {
			const mdParser = await getMdParser();
			const str = `### [include:path]`;
			const parsedStr = `{%include path="path" gratings="###" /%}`;

			const testParseStr = mdParser.preParse(str);

			expect(testParseStr).toEqual(parsedStr);
		});

		describe("стрелочки", () => {
			const str = `--> -> \\-> -->d-> \n--> ->`;
			const parsedStr = `→ → \\-> →d→ \n→ →`;
			const backParsedStr = `-> -> \\-> ->d-> \n-> ->`;
			test("preParse", async () => {
				const mdParser = await getMdParser();
				const testParseStr = mdParser.preParse(str);

				expect(testParseStr).toEqual(parsedStr);
			});
			test("backParse", async () => {
				const mdParser = await getMdParser();
				const testParseStr = mdParser.backParse(parsedStr);

				expect(testParseStr).toEqual(backParsedStr);
			});
		});

		describe("формулы", () => {
			test("простая строка", async () => {
				const mdParser = await getMdParser();
				const str = `текст $L = \\frac{1}{2} \\rho v^2 S C_L$ текст`;
				const parsedStr = `текст {%formula content="$L = \\\\frac{1}{2} \\\\rho v^2 S C_L$" /%} текст`;

				const testParseStr = mdParser.preParse(str);

				expect(testParseStr).toEqual(parsedStr);
			});

			test("несколько подряд", async () => {
				const mdParser = await getMdParser();
				const str = `$E = mc^2$$$$ \\int_a^b f(x)\\,dx = F(b) - F(a) $$$$E = mc^2$`;
				const parsedStr = `{%formula content="$E = mc^2$" /%}\${%formula content="$$ \\\\int_a^b f(x)\\\\,dx = F(b) - F(a) $$" /%}\${%formula content="$E = mc^2$" /%}`;

				const testParseStr = mdParser.preParse(str);

				expect(testParseStr).toEqual(parsedStr);
			});
		});

		describe("подстановки и формулы", () => {
			describe("не превращает подстановку в формулу", () => {
				test("два плейсхолдера в абзаце", async () => {
					const mdParser = await getMdParser();
					// biome-ignore lint/suspicious/noTemplateCurlyInString: testing ${} secret placeholders
					const str = "Use ${A.login} and ${A.password}.";

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(str);
				});

				test("плейсхолдер и $VAR", async () => {
					const mdParser = await getMdParser();
					// biome-ignore lint/suspicious/noTemplateCurlyInString: testing ${} secret placeholders
					const str = "Put ${API.token} into $HOME/.netrc.";

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(str);
				});

				test("одинокий $ перед плейсхолдером", async () => {
					const mdParser = await getMdParser();
					// biome-ignore lint/suspicious/noTemplateCurlyInString: testing ${} secret placeholders
					const str = "Price is $ and token ${A.token}.";

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(str);
				});

				test("три подряд", async () => {
					const mdParser = await getMdParser();
					// biome-ignore lint/suspicious/noTemplateCurlyInString: testing ${} secret placeholders
					const str = "три ${A.login} ${A.password} ${A.token}";

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(str);
				});

				test("цены вокруг плейсхолдера", async () => {
					const mdParser = await getMdParser();
					// biome-ignore lint/suspicious/noTemplateCurlyInString: testing ${} secret placeholders
					const str = "Стоит $5, токен ${A.token}, и $10";

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(str);
				});

				test("точки и пробел в имени", async () => {
					const mdParser = await getMdParser();
					// biome-ignore lint/suspicious/noTemplateCurlyInString: testing ${} secret placeholders
					const str = "${my.app.token} and ${my app.login}";

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(str);
				});

				test("экранированный плейсхолдер", async () => {
					const mdParser = await getMdParser();
					const str = "$${A.token} escaped";

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(str);
				});

				test("инлайн-код", async () => {
					const mdParser = await getMdParser();
					// biome-ignore lint/suspicious/noTemplateCurlyInString: testing ${} secret placeholders
					const str = "`${A.login}` in code and ${A.password}";

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(str);
				});

				test("блок кода", async () => {
					const mdParser = await getMdParser();
					// biome-ignore lint/suspicious/noTemplateCurlyInString: testing ${} secret placeholders
					const str = "```\necho ${A.token} $URL $HOME\n```";

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(str);
				});

				test("таблица", async () => {
					const mdParser = await getMdParser();
					// biome-ignore lint/suspicious/noTemplateCurlyInString: testing ${} secret placeholders
					const str = "{% table %}\n* ${A.login}\n* ${A.password}\n{% /table %}";

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(str);
				});

				// biome-ignore lint/suspicious/noTemplateCurlyInString: testing ${} substitutions in the test title
				test("вырожденный ${x}$ — цена правила", async () => {
					const mdParser = await getMdParser();
					// biome-ignore lint/suspicious/noTemplateCurlyInString: testing ${} substitutions
					const str = "a ${x}$ b";

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(str);
				});
			});

			describe("формула остаётся формулой рядом с подстановкой", () => {
				test("формула после плейсхолдера", async () => {
					const mdParser = await getMdParser();
					// biome-ignore lint/suspicious/noTemplateCurlyInString: testing ${} secret placeholders
					const str = "${A.token} and $x$ formula";
					// biome-ignore lint/suspicious/noTemplateCurlyInString: testing ${} secret placeholders
					const parsedStr = '${A.token} and {%formula content="$x$" /%} formula';

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(parsedStr);
				});

				test("формула вплотную", async () => {
					const mdParser = await getMdParser();
					// biome-ignore lint/suspicious/noTemplateCurlyInString: testing ${} secret placeholders
					const str = "${A.token}$x$";
					// biome-ignore lint/suspicious/noTemplateCurlyInString: testing ${} secret placeholders
					const parsedStr = '${A.token}{%formula content="$x$" /%}';

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(parsedStr);
				});

				test("экранированный плейсхолдер и формула", async () => {
					const mdParser = await getMdParser();
					const str = "$${A.token} и $x$";
					const parsedStr = '$${A.token} и {%formula content="$x$" /%}';

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(parsedStr);
				});

				// biome-ignore lint/suspicious/noTemplateCurlyInString: testing ${} substitutions in the test title
				test("пустые скобки ${} — не подстановка", async () => {
					const mdParser = await getMdParser();
					// biome-ignore lint/suspicious/noTemplateCurlyInString: testing ${} substitutions
					const str = "${}^{14}$C isotope";
					// biome-ignore lint/suspicious/noTemplateCurlyInString: testing ${} substitutions
					const parsedStr = '{%formula content="${}^{14}$" /%}C isotope';

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(parsedStr);
				});

				test("подстановка не из секретов — тоже атомарна", async () => {
					const mdParser = await getMdParser();
					// biome-ignore lint/suspicious/noTemplateCurlyInString: testing ${} substitutions
					const str = "${SOME_VAR} and $x$";
					// biome-ignore lint/suspicious/noTemplateCurlyInString: testing ${} substitutions
					const parsedStr = '${SOME_VAR} and {%formula content="$x$" /%}';

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(parsedStr);
				});
			});
		});

		describe("тег id в тег Markdoc", () => {
			const parsedStr = `{% #my-id %}`;

			test("квадратный", async () => {
				const mdParser = await getMdParser();
				const str = `[#:my-id]`;

				const testParseStr = mdParser.preParse(str);

				expect(testParseStr).toEqual(parsedStr);
			});

			test("фигурный", async () => {
				const mdParser = await getMdParser();
				const str = `{#my-id}`;

				const testParseStr = mdParser.preParse(str);

				expect(testParseStr).toEqual(parsedStr);
			});

			test("фигурный с пробелом", async () => {
				const mdParser = await getMdParser();
				const str = `{ #my-id }`;

				const testParseStr = mdParser.preParse(str);

				expect(testParseStr).toEqual(parsedStr);
			});
		});

		describe("комментарии", () => {
			test("строчный становится тегом с его текстом", async () => {
				const mdParser = await getMdParser();
				const str = `текст <!-- комментарий --> текст`;
				const parsedStr = `текст {%source-comment hex="${encodeCommentText(" комментарий ")}" /%} текст`;

				const testParseStr = mdParser.preParse(str);

				expect(testParseStr).toEqual(parsedStr);
			});

			test("многострочный становится одним тегом со всеми строками", async () => {
				const mdParser = await getMdParser();
				const str = `текст <!-- комментарий\nкомментарий2\nкомментарий3\n--> текст`;
				const text = " комментарий\nкомментарий2\nкомментарий3\n";
				const parsedStr = `текст {%source-comment hex="${encodeCommentText(text)}" /%} текст`;

				const testParseStr = mdParser.preParse(str);

				expect(testParseStr).toEqual(parsedStr);
			});
		});
		test("переменные", async () => {
			const mdParser = await getMdParser();
			const str = `{% $lang %} {% $user.name %}`;
			const parsedStr = `{% $lang %} {% $user.name %}`;

			const testParseStr = mdParser.preParse(str);

			expect(testParseStr).toEqual(parsedStr);
		});

		test("двойные ковычки", async () => {
			const mdParser = await getMdParser();
			const str = `[cut:test test "test"]`;
			const parsedStr = `{%cut text="test test \\"test\\"" %}`;

			const testParseStr = mdParser.preParse(str);

			expect(testParseStr).toEqual(parsedStr);
		});

		test("комментарий", async () => {
			const mdParser = await getMdParser();
			const str = `[comment:wtere]\n[/comment]`;
			const parsedStr = `{%comment id="wtere" %}\n{%/comment%}`;

			const testParseStr = mdParser.preParse(str);

			expect(testParseStr).toEqual(parsedStr);
		});

		test("ответ на комментарий", async () => {
			const mdParser = await getMdParser();
			const str = `[answer:email:time]\n[/answer]`;
			const parsedStr = `{%answer mail="email" dateTime="time" %}\n{%/answer%}`;

			const testParseStr = mdParser.preParse(str);

			expect(testParseStr).toEqual(parsedStr);
		});
	});

	describe("пропускает", () => {
		describe("экранирование", () => {
			test("тег DocReader", async () => {
				const mdParser = await getMdParser();
				const str = "\\[ [test:text1:text2] \\]";
				const parsedStr = `\\[ {%test attr1="text1" attr2="text2" /%} \\]`;
				mdParser.use({
					render: "Test",
					attributes: {
						attr1: { type: String },
						attr2: { type: String },
					},
				});

				const testParseStr = mdParser.preParse(str);

				expect(testParseStr).toEqual(parsedStr);
			});
		});

		describe("блок кода", () => {
			describe("инлайновый", () => {
				test("тег DocReader", async () => {
					const mdParser = await getMdParser();
					const str = "`[test:text1:text2]`";
					const parsedStr = "`[test:text1:text2]`";
					mdParser.use({
						render: "Test",
						attributes: {
							attr1: { type: String },
							attr2: { type: String },
						},
					});

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(parsedStr);
				});
			});

			describe("блочный", () => {
				test("тег DocReader", async () => {
					const mdParser = await getMdParser();
					const str = "```\n[test:text1:text2]\n```";
					const parsedStr = "```\n[test:text1:text2]\n```";
					mdParser.use({
						render: "Test",
						attributes: {
							attr1: { type: String },
							attr2: { type: String },
						},
					});

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(parsedStr);
				});

				test("с <html> внутри", async () => {
					const mdParser = await getMdParser();
					const str = "```\n<html>\n<p>test</p>\n</html>\n```";
					const parsedStr = "```\n<html>\n<p>test</p>\n</html>\n```";

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(parsedStr);
				});
			});
			describe("внутри блока кода", () => {
				test("без языка", async () => {
					const mdParser = await getMdParser();
					const str = "```\n```\n[test:text1:text2]\n```\n```";
					const parsedStr = "```\n```\n[test:text1:text2]\n```\n```";
					mdParser.use({
						render: "Test",
						attributes: {
							attr1: { type: String },
							attr2: { type: String },
						},
					});

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(parsedStr);
				});
				test("с языком", async () => {
					const mdParser = await getMdParser();
					const str = "```yaml\n```md\n[test:text1:text2]\n```\n```";
					const parsedStr = "```yaml\n```md\n[test:text1:text2]\n```\n```";
					mdParser.use({
						render: "Test",
						attributes: {
							attr1: { type: String },
							attr2: { type: String },
						},
					});

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(parsedStr);
				});
				test("с пробелами", async () => {
					const mdParser = await getMdParser();
					const str = "```\n```\n    [test:text1:text2]\n    [test:text3:textx4]\n```\n```";
					const parsedStr = "```\n```\n    [test:text1:text2]\n    [test:text3:textx4]\n```\n```";
					mdParser.use({
						render: "Test",
						attributes: {
							attr1: { type: String },
							attr2: { type: String },
						},
					});

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(parsedStr);
				});
				test("с другим кодом блока", async () => {
					const mdParser = await getMdParser();
					const str = `
	\`\`\`
	wpdawpld
	\`\`\`

	\`\`\`
		\`\`\`ts-diagram
		<описание диаграммы>
		\`\`\`
	\`\`\`
	`;
					const parsedStr = `
	\`\`\`
	wpdawpld
	\`\`\`

	\`\`\`
		\`\`\`ts-diagram
		<описание диаграммы>
		\`\`\`
	\`\`\`
	`;
					mdParser.use({
						render: "Test",
						attributes: {
							attr1: { type: String },
							attr2: { type: String },
						},
					});

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(parsedStr);
				});
			});
			describe("внутри блока кода", () => {
				test("без языка", async () => {
					const mdParser = await getMdParser();
					const str = "```\n```\n[test:text1:text2]\n```\n```";
					const parsedStr = "```\n```\n[test:text1:text2]\n```\n```";
					mdParser.use({
						render: "Test",
						attributes: {
							attr1: { type: String },
							attr2: { type: String },
						},
					});

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(parsedStr);
				});
				test("с языком", async () => {
					const mdParser = await getMdParser();
					const str = "```yaml\n```md\n[test:text1:text2]\n```\n```";
					const parsedStr = "```yaml\n```md\n[test:text1:text2]\n```\n```";
					mdParser.use({
						render: "Test",
						attributes: {
							attr1: { type: String },
							attr2: { type: String },
						},
					});

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(parsedStr);
				});
				test("с пробелами", async () => {
					const mdParser = await getMdParser();
					const str = "```\n```\n    [test:text1:text2]\n    [test:text3:textx4]\n```\n```";
					const parsedStr = "```\n```\n    [test:text1:text2]\n    [test:text3:textx4]\n```\n```";
					mdParser.use({
						render: "Test",
						attributes: {
							attr1: { type: String },
							attr2: { type: String },
						},
					});

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(parsedStr);
				});
				test("с другим кодом блока", async () => {
					const mdParser = await getMdParser();
					const str = `
	\`\`\`
	wpdawpld
	\`\`\`

	\`\`\`
		\`\`\`ts-diagram
		<описание диаграммы>
		\`\`\`
	\`\`\`
	`;
					const parsedStr = `
	\`\`\`
	wpdawpld
	\`\`\`

	\`\`\`
		\`\`\`ts-diagram
		<описание диаграммы>
		\`\`\`
	\`\`\`
	`;
					mdParser.use({
						render: "Test",
						attributes: {
							attr1: { type: String },
							attr2: { type: String },
						},
					});

					const testParseStr = mdParser.preParse(str);

					expect(testParseStr).toEqual(parsedStr);
				});
			});
		});
	});

	describe("пустые строки в пустые строки с неразрывным пробелом", () => {
		test("1", async () => {
			const mdParser = await getMdParser();

			const str = "Paragraph\n\n\n\nParagraph";
			const parsedStr = `Paragraph\n\n&nbsp;\n\nParagraph`;

			const testParseStr = mdParser.preParse(str);

			expect(testParseStr).toEqual(parsedStr);
		});

		test("2", async () => {
			const mdParser = await getMdParser();

			const str = "Paragraph\n\n\n\n\n\nParagraph";
			const parsedStr = `Paragraph\n\n&nbsp;\n\n&nbsp;\n\nParagraph`;

			const testParseStr = mdParser.preParse(str);

			expect(testParseStr).toEqual(parsedStr);
		});

		test("3", async () => {
			const mdParser = await getMdParser();

			const str = "Paragraph\n\n\n\n\n\n\n\nParagraph";
			const parsedStr = `Paragraph\n\n&nbsp;\n\n&nbsp;\n\n&nbsp;\n\nParagraph`;

			const testParseStr = mdParser.preParse(str);

			expect(testParseStr).toEqual(parsedStr);
		});

		test("4", async () => {
			const mdParser = await getMdParser();

			const str = "Paragraph\n\n\n\n\n\n\n\n\n\nParagraph";
			const parsedStr = `Paragraph\n\n&nbsp;\n\n&nbsp;\n\n&nbsp;\n\n&nbsp;\n\nParagraph`;

			const testParseStr = mdParser.preParse(str);

			expect(testParseStr).toEqual(parsedStr);
		});

		test("an empty paragraph before an indented code block stays out of the code", async () => {
			const mdParser = await getMdParser();

			expect(mdParser.preParse("Paragraph\n\n\n\n    code")).toEqual("Paragraph\n\n&nbsp;\n\n    code");
		});
	});

	describe("элемент списка без текста на той же строке, что и пункт списка", () => {
		test("маркированный", async () => {
			const mdParser = await getMdParser();

			const str = `
-  
   text`;
			const parsedStr = `
-  \u00A0
   text`;

			const testParseStr = mdParser.backParse(str);

			expect(testParseStr).toEqual(parsedStr);
		});

		test("нумерованный", async () => {
			const mdParser = await getMdParser();

			const str = `
1. 
   text`;
			const parsedStr = `
1. \u00A0
   text`;

			const testParseStr = mdParser.backParse(str);

			expect(testParseStr).toEqual(parsedStr);
		});

		test("многомерный", async () => {
			const mdParser = await getMdParser();

			const str = `
1. 1
   text
2. 
   1. 
      -  i
      -  ii
      -  
         iii
   2. b`;
			const parsedStr = `
1. 1
   text
2. \u00A0
   1. \u00A0
      -  i
      -  ii
      -  \u00A0
         iii
   2. b`;

			const testParseStr = mdParser.backParse(str);

			expect(testParseStr).toEqual(parsedStr);
		});
	});

	test("таблица с пустыми строками", async () => {
		const mdParser = await getMdParser();

		const str = `
{% table %}

---

*  {% isHeader=true %}

   

   text

*  

   text

*  text

   text

---

*  {% isHeader=true %}

   text

*  text

*  

{% /table %}`;
		const parsedStr = `
{% table %}

---

*  {% isHeader=true %}

   

   text

*  \u00A0

   text

*  text

   text

---

*  {% isHeader=true %}

   text

*  text

*  \u00A0

{% /table %}`;

		const testParseStr = mdParser.preParse(str);

		expect(testParseStr).toEqual(parsedStr);
	});

	test("таблица с дополнительными атрибутами", async () => {
		const mdParser = await getMdParser();

		const str = `
{% table %}

---

*  {% isHeader=true align="left" %}

   

   text

*  

   text

*  text

   text

---

*  {% isHeader=true %}

   text

*  text

*  

{% /table %}`;
		const parsedStr = `
{% table %}

---

*  {% isHeader=true align="left" %}

   

   text

*  \u00A0

   text

*  text

   text

---

*  {% isHeader=true %}

   text

*  text

*  \u00A0

{% /table %}`;

		const testParseStr = mdParser.preParse(str);

		expect(testParseStr).toEqual(parsedStr);
	});

	test("нет ошибочного срабатывания при парсинге таблиц", async () => {
		const mdParser = await getMdParser();

		const str = `
*

    *`;
		const parsedStr = `
*

    *`;

		const testParseStr = mdParser.preParse(str);

		expect(testParseStr).toEqual(parsedStr);
	});

	describe("html теги", () => {
		describe("без атрибутов", () => {
			test("инлайн", async () => {
				const mdParser = await getMdParser();

				const str = "[html:iframe] <tag></tag> [/html]";
				const parsedStr = `{%html mode="iframe" %}\n\`\`\`\n <tag></tag> \n\`\`\`\n{%/html%}`;

				const testParseStr = mdParser.preParse(str);

				expect(testParseStr).toEqual(parsedStr);
			});
			test("блочный", async () => {
				const mdParser = await getMdParser();

				const str = "[html:iframe]\n<tag></tag>\n[/html]";
				const parsedStr = `{%html mode="iframe" %}\n\`\`\`\n\n<tag></tag>\n\n\`\`\`\n{%/html%}`;

				const testParseStr = mdParser.preParse(str);

				expect(testParseStr).toEqual(parsedStr);
			});
		});
		describe("с атрибутами", () => {
			test("инлайн", async () => {
				const mdParser = await getMdParser();

				const str = `[html:iframe] <tag attr1="1" attr2="2"></tag> [/html]`;
				const parsedStr = `{%html mode="iframe" %}\n\`\`\`\n <tag attr1="1" attr2="2"></tag> \n\`\`\`\n{%/html%}`;

				const testParseStr = mdParser.preParse(str);

				expect(testParseStr).toEqual(parsedStr);
			});
			test("блочный", async () => {
				const mdParser = await getMdParser();

				const str = `[html:iframe]\n<tag attr1="1" attr2="2"></tag>\n[/html]`;
				const parsedStr = `{%html mode="iframe" %}\n\`\`\`\n\n<tag attr1="1" attr2="2"></tag>\n\n\`\`\`\n{%/html%}`;

				const testParseStr = mdParser.preParse(str);

				expect(testParseStr).toEqual(parsedStr);
			});
		});
		test("несколько подряд", async () => {
			const mdParser = await getMdParser();

			const str = `[html:iframe]\n<tag attr1="1" attr2="2"></tag>\n[/html]\n[html:unsafe]\n<tag attr1="1" attr2="2"></tag>\n[/html]`;
			const parsedStr = `{%html mode="iframe" %}\n\`\`\`\n\n<tag attr1="1" attr2="2"></tag>\n\n\`\`\`\n{%/html%}\n{%html mode="unsafe" %}\n\`\`\`\n\n<tag attr1="1" attr2="2"></tag>\n\n\`\`\`\n{%/html%}`;

			const testParseStr = mdParser.preParse(str);

			expect(testParseStr).toEqual(parsedStr);
		});
		test("with comments/dash/arrow", async () => {
			const mdParser = await getMdParser();

			const str = `[html]\n\n<p>HTML</p>\n\n<!-- comment -->\n\n<p>HTML</p>\n\n[/html]\n\n<html>\n\n<p>HTML</p>\n\n<!-- comment -->\n\n<p>HTML</p>\n\n</html>`;
			const parsedStr = `{%html mode="iframe" %}\n\`\`\`\n\n\n<p>HTML</p>\n\n<!-- comment -->\n\n<p>HTML</p>\n\n\n\`\`\`\n{%/html%}\n\n<html>\n\`\`\`\n\n\n<p>HTML</p>\n\n<!-- comment -->\n\n<p>HTML</p>\n\n\n\`\`\`\n</html>`;

			const testParseStr = mdParser.preParse(str);

			expect(testParseStr).toEqual(parsedStr);
		});
	});
	test("скобки внутри изображений", async () => {
		const mdParser = await getMdParser();

		const str = `paragraph1\n![image](https://test.com/image.png "title (brackets text)")\nparagraph2`;
		const parsedStr = `paragraph1\n![image](https://test.com/image.png "title (brackets text)")\nparagraph2`;

		const testParseStr = mdParser.preParse(str);

		expect(testParseStr).toEqual(parsedStr);
	});

	describe("начальные переводы строк обрабатываются корректно", () => {
		const testCases = [
			{ input: "Paragraph", expected: "Paragraph" },
			{ input: "\nParagraph", expected: "\nParagraph" },
			{ input: "\n\nParagraph", expected: "&nbsp;\n\nParagraph" },
			{ input: "\n\n\nParagraph", expected: "&nbsp;\n\n&nbsp;\n\nParagraph" },
			{ input: "\n\n\n\nParagraph", expected: "&nbsp;\n\n&nbsp;\n\nParagraph" },
			{ input: "\n\n\n\n\nParagraph", expected: "&nbsp;\n\n&nbsp;\n\n&nbsp;\n\nParagraph" },
		];

		for (let i = 0; i < testCases.length; i++) {
			test(`различное количество переносов строк в начале документа ${i}`, async () => {
				const mdParser = await getMdParser();
				const { input, expected } = testCases[i];
				const result = mdParser.preParse(input);
				expect(result).toEqual(expected);
			});
		}
	});

	describe("квадратные скобки обрабатываются корректно", () => {
		test("не обрабатывает ссылку в markdown формате", async () => {
			const mdParser = await getMdParser();
			const str = "[icon](./some/link)";
			const parsedStr = "[icon](./some/link)";

			const testParseStr = mdParser.preParse(str);

			expect(testParseStr).toEqual(parsedStr);
		});

		test("не обрабатывает изображение в markdown формате", async () => {
			const mdParser = await getMdParser();
			const str = "![image](./some/link/to/image)";
			const parsedStr = "![image](./some/link/to/image)";

			const testParseStr = mdParser.preParse(str);

			expect(testParseStr).toEqual(parsedStr);
		});

		test("обрабатывает несколько тегов подряд", async () => {
			const mdParser = await getMdParser();
			const str = "[icon:code][cmd:text]";
			const parsedStr = `{%icon code="code" /%}{%cmd text="text" /%}`;
			mdParser.use({
				render: "Test",
				attributes: {
					attr1: { type: String },
					attr2: { type: String },
				},
			});

			const testParseStr = mdParser.preParse(str);

			expect(testParseStr).toEqual(parsedStr);
		});

		test("обрабатывает тег с текстом после него", async () => {
			const mdParser = await getMdParser();
			const str = "[test:text1:text2]some text";
			const parsedStr = `{%test attr1="text1" attr2="text2" /%}some text`;
			mdParser.use({
				render: "Test",
				attributes: {
					attr1: { type: String },
					attr2: { type: String },
				},
			});

			const testParseStr = mdParser.preParse(str);

			expect(testParseStr).toEqual(parsedStr);
		});
	});

	test("ссылки игнорируются", async () => {
		const mdParser = await getMdParser();
		const str =
			"[http://example.com/asdasd\\$](http://example.com/asdasd$) <http://example.com> [https://regex101.com/\\*\\~\\[\\]\\_\\$%7B%3C](https://regex101.com/*~[]_$%7B%3C)";

		const testParseStr = mdParser.preParse(str);

		expect(testParseStr).toEqual(str);
	});

	test("строка с большим количеством отступов не вызывает зависания", async () => {
		const mdParser = await getMdParser();
		const str = `${" ".repeat(10000)}\n${" ".repeat(10000)}`;

		const start = Date.now();
		const result = mdParser.preParse(str);
		const elapsed = Date.now() - start;

		expect(result).toEqual(str);
		expect(elapsed).toBeLessThan(1000);
	});

	test("определяет нужные препроцессоры без повторных includes по строке", async () => {
		const mdParser = await getMdParser();
		const content = "Обычный markdown без специального синтаксиса";
		class ContentWithoutIncludes extends String {
			override includes(): boolean {
				throw new Error("preParse must scan content once");
			}
		}

		expect(mdParser.preParse(new ContentWithoutIncludes(content) as unknown as string)).toBe(content);
	});
});
