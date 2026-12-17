import { DIFF_CONTAINERS, IGNORED_ATTRS } from "@ext/git/core/Diff/logic/canonicalChanges";
import compareDocuments from "@ext/git/core/Diff/logic/compareDocuments";
import normalizeForDiff from "@ext/git/core/Diff/logic/normalizeForDiff";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import { AppSettings } from "@ext/settings/levels/app-settings";
import type { JSONContent } from "@tiptap/core";

const schema = getSchema();
const OPTIONS = {
	minSimilarity: AppSettings.contentCompare.minSimilarity.default,
	sensitivity: AppSettings.contentCompare.sensitivity.default,
	minMatchLength: AppSettings.contentCompare.minMatchLength.default,
};

const cell = (text: string, colwidth: number[] | null): JSONContent => ({
	type: "tableCell",
	attrs: { colwidth },
	content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const table = (headerWidth: number[] | null, bodyWidth: number[] | null): JSONContent => ({
	type: "doc",
	content: [
		{
			type: "table",
			content: [
				{ type: "tableRow", content: [cell("Элемент", headerWidth), cell("Блочный узел", null)] },
				{ type: "tableRow", content: [cell("Ссылка", bodyWidth), cell("Нет", null)] },
				{ type: "tableRow", content: [cell("Примечание", bodyWidth), cell("Да", null)] },
			],
		},
	],
});

const paragraph = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });

const list = (tight: boolean, ...items: string[]): JSONContent => ({
	type: "bulletList",
	attrs: { tight, containTaskList: false },
	content: items.map((text) => ({ type: "listItem", content: [paragraph(text)] })),
});

const tab = (name: string, idx: number, content: JSONContent[]): JSONContent => ({
	type: "tab",
	attrs: { name, icon: null, tag: null, idx, property: null },
	content,
});

// A list written by hand with blank lines between items is loose; Gramax saves every list tight.
const editions = (tight: boolean, enterpriseIntro: string): JSONContent => ({
	type: "doc",
	content: [
		{
			type: "tabs",
			attrs: {
				childAttrs: [
					{ name: "Облако", idx: 0 },
					{ name: "Энтерпрайз", idx: 1 },
					{ name: "Open Source", idx: 2 },
				],
			},
			content: [
				tab("Облако", 0, [
					paragraph("Пространство создается при первом входе."),
					list(tight, "Каталоги", "Настройки"),
				]),
				tab("Энтерпрайз", 1, [paragraph(enterpriseIntro), list(tight, "Роли", "Лицензии")]),
				tab("Open Source", 2, [
					paragraph("Пространство -- папка на компьютере."),
					list(tight, "Название", "Иконка"),
				]),
			],
		},
	],
});

describe("normalizeForDiff", () => {
	const options = { ...OPTIONS, normalize: normalizeForDiff };

	it("ignores a column width the table plugin copied into body rows", () => {
		expect(compareDocuments(table([180], null), table([180], [180]), schema, options)).toEqual([]);
	});

	it("still reports a changed header width, the one markdown keeps", () => {
		expect(compareDocuments(table([180], [180]), table([240], [240]), schema, options)).not.toEqual([]);
	});

	const heading = (id: string, isCustomId = false) => ({
		type: "doc",
		content: [{ type: "heading", attrs: { level: 2, id, isCustomId }, content: [{ type: "text", text: "Setup" }] }],
	});

	it("ignores an automatic heading id renumbered by a section above it", () => {
		expect(compareDocuments(heading("setup-1"), heading("setup-2"), schema, options)).toEqual([]);
	});

	it("still reports a changed custom heading id", () => {
		expect(compareDocuments(heading("old", true), heading("new", true), schema, options)).not.toEqual([]);
	});

	it("ignores runtime material resolution attrs on fragment nodes and fragment-link marks", () => {
		const docWithRuntime = (owner: string, path: string): JSONContent => ({
			type: "doc",
			content: [
				{
					type: "fragment",
					attrs: {
						id: "shared",
						type: "workspace",
						path,
						owner,
						material: { kind: "fragment", owner, path },
						reference: { kind: "fragment", id: "shared", lookedUpIn: "docs", scope: "workspace" },
					},
				},
				{
					type: "paragraph",
					content: [
						{
							type: "text",
							text: "Link",
							marks: [
								{
									type: "fragment-link",
									attrs: {
										id: "shared",
										material: { kind: "fragment", owner, path },
										reference: { kind: "fragment", id: "shared", lookedUpIn: "docs" },
										error: { reason: "unavailable" },
									},
								},
							],
						},
					],
				},
			],
		});
		expect(
			compareDocuments(
				docWithRuntime("tools", "tools/a.md"),
				docWithRuntime("local", "docs/.gramax/fragments/shared.md"),
				schema,
				{ ...options, ignoreAttrs: IGNORED_ATTRS },
			),
		).toEqual([]);
	});

	it("reports only the edited tab when saving rewrote hand-written loose lists as tight", () => {
		const changes = compareDocuments(
			editions(false, "Пространство получает настройки с сервера."),
			editions(true, "Пространство получает настройки с сервера компании."),
			schema,
			{ ...options, containers: DIFF_CONTAINERS },
		);

		expect(changes.map((change) => [change.type, change.nodeB?.textContent])).toEqual([
			["modified", "Пространство получает настройки с сервера компании."],
		]);
	});

	it("still reports an item added to a list whose tightness changed", () => {
		const before = { type: "doc", content: [list(false, "Роли", "Лицензии")] };
		const after = { type: "doc", content: [list(true, "Роли", "Лицензии", "Группы")] };

		expect(compareDocuments(before, after, schema, options)).not.toEqual([]);
	});
});
