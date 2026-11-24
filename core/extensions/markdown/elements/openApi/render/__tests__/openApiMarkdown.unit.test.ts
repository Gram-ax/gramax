import renderOpenApiMarkdown from "@ext/markdown/elements/openApi/render/openApiMarkdown";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

/**
 * Два имени свелись в одно с булевым параметром, и это ровно тот рефакторинг, в котором тихо прячется
 * инверсия: перепутанные ветки дают описания без абзацев и списков и summary, обёрнутые в блок. Ни одного
 * теста на этой паре не было — единственный вызывающий её не проверял.
 *
 * Рендерер отдаёт React-узел (контракт пакета — `ReactNode`), разметка внутри него — строка от markdown-it.
 * Смотрим на итоговый HTML узла: он один и тот же для теста и для потребителя.
 */
const html = (markdown: string, inline: boolean) =>
	renderToStaticMarkup(renderOpenApiMarkdown(markdown, { inline }) as ReactElement);

describe("Markdown in an OpenAPI description", () => {
	it("Renders a block description as blocks", () => {
		expect(html("Первый абзац\n\nВторой абзац", false)).toContain("<p>");
	});

	it("Renders an inline summary without wrapping it in a block", () => {
		expect(html("**жирный** текст", true)).not.toContain("<p>");
		expect(html("**жирный** текст", true)).toContain("<strong>");
	});
});
