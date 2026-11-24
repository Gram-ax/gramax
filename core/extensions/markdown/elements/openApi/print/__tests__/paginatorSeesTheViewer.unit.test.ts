/**
 * @jest-environment jsdom
 *
 * Контракт между экспортом и вьюером: экспорт делит блок по именам, которые рисует пакет. Юнит-тесты
 * пагинатора работают на рукописной разметке и поэтому переживают любое переименование в пакете — этот
 * поднимает настоящий вьюер и спрашивает у него то же, что спросит экспорт.
 */

import OpenApiPaginator from "@ext/markdown/elements/openApi/print/OpenApiPaginator";
import { FLOWING_CONTAINERS } from "@ext/markdown/elements/openApi/print/openApiHandler";
import OpenApiViewer from "@ext/markdown/elements/openApi/render/OpenApiViewer";
import type { OpenApiSpec } from "@gramax/openapi-viewer";
import { act, render } from "@testing-library/react";
import { createElement } from "react";

const SPEC = {
	openapi: "3.0.4",
	// Описание из нескольких блоков — как в настоящих спеках: заголовок, абзацы, список. На описании в одну
	// строку обёртка markdown имеет единственного ребёнка, и проверка ниже становится ложно-зелёной.
	info: {
		title: "Petstore",
		version: "1.0.0",
		description: "# Особенности API\n\nПервый абзац.\n\nВторой абзац.\n\n- пункт\n- ещё пункт",
	},
	tags: [{ name: "Pets", description: "Операции над питомцами." }],
	servers: [{ url: "https://api.example.test" }],
	paths: {
		"/pets": {
			get: {
				tags: ["Pets"],
				operationId: "listPets",
				summary: "List pets",
				// Описание операции — то, из-за чего карточка перерастает страницу: без него цепочка ниже пуста.
				description: "Первый абзац операции.\n\nВторой абзац операции.",
				responses: { 200: { description: "ok" } },
			},
		},
	},
	components: { schemas: { Pet: { type: "object", properties: { id: { type: "integer" } } } } },
} as unknown as OpenApiSpec;

const settle = async () => {
	await act(async () => {
		await Promise.resolve();
	});
};

describe("Экспорт узнаёт разметку вьюера", () => {
	test("оболочка страницы — та, на которой блок перестаёт быть одним узлом", async () => {
		const view = render(createElement(OpenApiViewer, { spec: SPEC }));
		await settle();

		const block = view.container.firstElementChild as HTMLElement;
		expect(block.querySelector("openapi-doc")).not.toBeNull();
		expect(OpenApiPaginator.contentHost(block)).not.toBeNull();
	});

	test("контейнеры потока названы так же, как их рисует пакет", async () => {
		const view = render(createElement(OpenApiViewer, { spec: SPEC }));
		await settle();

		const doc = view.container.querySelector("openapi-doc") as HTMLElement;
		// Ровно те имена, по которым `openApiHandler` решает, что содержимое узла течёт по страницам.
		for (const name of [
			"doc-header",
			"doc-body",
			"api-section",
			"section-body",
			"operation-stack",
			"op-card",
			"op-body",
			"models-section",
			"model-card",
			"model-content",
		])
			expect({ name, found: Boolean(doc.querySelector(`.${name}`)) }).toEqual({ name, found: true });
	});
	// Экспорт делит контейнер, раздавая его детей. Ребёнок без имени — не деление: содержимое уезжает в
	// страницу одной колонной и переполняет её на свою высоту. Карточка операции или схемы тоже делится —
	// с тех пор как на бумагу она идёт раскрытой: неделимая карточка выше листа печаталась бы обрезанной.
	// Она не в списке: между ней и телом стоит одна безымянная обёртка кита, и цепочку «карточка → обёртка →
	// тело» экспорт строит по структуре (`bodyOf` в openApiHandler), а не по имени.
	test("между контейнером потока и содержимым нет узла без имени", async () => {
		const view = render(createElement(OpenApiViewer, { spec: SPEC }));
		await settle();

		const doc = view.container.querySelector("openapi-doc") as HTMLElement;
		const nameless = [...doc.querySelectorAll(FLOWING_CONTAINERS.map((name) => `.${name}`).join(","))]
			.filter((container) => container.children.length === 1)
			.map((container) => ({ container: container.className.split(" ")[0], only: container.firstElementChild }))
			.filter(({ only }) => only !== null && only.children.length > 1 && !only.className)
			.map(
				({ container, only }) =>
					`${container} → ${only?.tagName.toLowerCase()} (детей ${only?.children.length})`,
			);

		expect(nameless).toEqual([]);
	});

	// Экспорт раздаёт детей тела карточки. Если между телом и абзацами есть звено, чьего имени нет в списке,
	// оно едет в страницу одним куском: операция с длинным описанием не влезает, и на бумаге её обрезает.
	test("от тела карточки до абзацев описания каждое звено названо", async () => {
		const view = render(createElement(OpenApiViewer, { spec: SPEC }));
		await settle();

		const doc = view.container.querySelector("openapi-doc") as HTMLElement;
		const body = doc.querySelector(".op-body");
		const paragraph = body?.querySelector("p");
		expect({ body: !!body, paragraph: !!paragraph }).toEqual({ body: true, paragraph: true });

		const unnamed: string[] = [];
		for (let node = paragraph?.parentElement; node && node !== body; node = node.parentElement) {
			const names = String(node.className || "").split(" ");
			if (!names.some((name) => FLOWING_CONTAINERS.includes(name)))
				unnamed.push(`${node.tagName.toLowerCase()}.${names.slice(0, 2).join(".")}`);
		}

		expect(unnamed).toEqual([]);
	});
});
