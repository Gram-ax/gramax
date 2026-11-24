import collapseDeleted from "@ext/git/core/Diff/logic/collapseDeleted";
import type { DiffChange } from "@gaurussel/tiptap-diff-utility";
import { Schema } from "prosemirror-model";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: { group: "block", content: "inline*", toDOM: () => ["p", 0] },
		item: { group: "block", content: "paragraph+", toDOM: () => ["div", 0] },
		text: { group: "inline" },
	},
});

const BEFORE = "Срок два дня. Отдельного экрана настройки депо не предусмотрено вовсе. Итог письмом.";
const AFTER = "Срок два дня. Депо теперь настраивается прямо на карте маршрутов. Итог письмом.";

const mount = (getThreshold: () => number | undefined) => {
	const place = document.createElement("div");
	document.body.appendChild(place);

	// Keep the library's shape (`posB`, no `from`): adding `from` hides the fallback under test.
	const change = {
		type: "modified",
		posA: 0,
		posB: 0,
		nodeA: { textContent: BEFORE },
		nodeB: { textContent: AFTER, nodeSize: AFTER.length + 2 },
	} as unknown as DiffChange;

	const view = new EditorView(place, {
		state: EditorState.create({
			schema,
			doc: schema.node("doc", null, [schema.node("paragraph", null, [schema.text(AFTER)])]),
			plugins: [collapseDeleted(() => [change], getThreshold)],
		}),
	});

	const inline = document.createElement("span");
	inline.className = "diff-inline-deleted";
	inline.textContent = "Отдельного экрана настройки депо не предусмотрено вовсе.";
	view.dom.querySelector("p")?.prepend(inline);
	view.dispatch(view.state.tr);

	return { view, inline };
};

describe("collapse threshold in a live view", () => {
	it("collapses the rewritten sentence at the default and not at 1", () => {
		const { inline: collapsed } = mount(() => undefined);
		expect(collapsed.classList.contains("diff-inline-collapsed")).toBe(true);

		const { inline: open } = mount(() => 1);
		expect(open.classList.contains("diff-inline-collapsed")).toBe(false);
	});

	it("exposes a collapsed deletion as a button that Enter expands", () => {
		const { inline } = mount(() => undefined);
		expect(inline.getAttribute("role")).toBe("button");
		expect(inline.getAttribute("aria-expanded")).toBe("false");

		inline.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));

		expect(inline.getAttribute("aria-expanded")).toBe("true");
		expect(inline.classList.contains("diff-inline-collapsed")).toBe(false);
	});

	it("drops the button role when the deletion stays inline", () => {
		const { inline } = mount(() => 1);
		expect(inline.hasAttribute("role")).toBe(false);
		expect(inline.hasAttribute("tabindex")).toBe(false);
	});

	it("collapses a long inline deletion even when the block stays under the threshold", () => {
		const { view, inline } = mount(() => 1);
		expect(inline.classList.contains("diff-inline-collapsed")).toBe(false);

		inline.textContent =
			"при клонировании второго репозитория Gramax сообщает, что каталог уже существует, а если обойти ограничение и переименовать папку вручную, ссылки перестают открываться";
		view.dispatch(view.state.tr);
		expect(inline.classList.contains("diff-inline-collapsed")).toBe(true);
	});

	it("collapses a pure deletion that takes most of the old paragraph", () => {
		const kept = "Как администратор в нужную документацию и не видели остальные каталоги.";
		const deleted =
			"портала, я хочу назначить один каталог корневым для портала, чтобы пользователи сразу попадали";
		const change = {
			type: "modified",
			posB: 0,
			nodeA: {
				textContent: `Как администратор ${deleted} в нужную документацию и не видели остальные каталоги.`,
			},
			nodeB: { textContent: kept, nodeSize: kept.length + 2 },
		} as unknown as DiffChange;
		const mountDeletion = (threshold: number | undefined) => {
			const place = document.createElement("div");
			document.body.appendChild(place);
			const view = new EditorView(place, {
				state: EditorState.create({
					schema,
					doc: schema.node("doc", null, [schema.node("paragraph", null, [schema.text(kept)])]),
					plugins: [
						collapseDeleted(
							() => [change],
							() => threshold,
						),
					],
				}),
			});
			const inline = document.createElement("span");
			inline.className = "diff-inline-deleted";
			inline.textContent = deleted;
			view.dom.querySelector("p")?.prepend(inline);
			view.dispatch(view.state.tr);
			return inline;
		};

		expect(mountDeletion(undefined).classList.contains("diff-inline-collapsed")).toBe(true);
		expect(mountDeletion(1).classList.contains("diff-inline-collapsed")).toBe(false);
	});

	it("keeps an edit in a short paragraph open, like a table cell number", () => {
		const place = document.createElement("div");
		document.body.appendChild(place);
		const change = {
			type: "modified",
			posB: 0,
			nodeA: { textContent: "8" },
			nodeB: { textContent: "9", nodeSize: 3 },
		} as unknown as DiffChange;
		const view = new EditorView(place, {
			state: EditorState.create({
				schema,
				doc: schema.node("doc", null, [schema.node("paragraph", null, [schema.text("9")])]),
				plugins: [
					collapseDeleted(
						() => [change],
						() => undefined,
					),
				],
			}),
		});
		const inline = document.createElement("span");
		inline.className = "diff-inline-deleted";
		inline.textContent = "8";
		view.dom.querySelector("p")?.prepend(inline);
		view.dispatch(view.state.tr);

		expect(inline.classList.contains("diff-inline-collapsed")).toBe(false);
	});

	it("follows the getter on the next transaction without a remount", () => {
		let threshold = 0.5;
		const { view, inline } = mount(() => threshold);
		expect(inline.classList.contains("diff-inline-collapsed")).toBe(true);

		threshold = 1;
		view.dispatch(view.state.tr);
		expect(inline.classList.contains("diff-inline-collapsed")).toBe(false);

		threshold = 0.5;
		view.dispatch(view.state.tr);
		expect(inline.classList.contains("diff-inline-collapsed")).toBe(true);
	});

	it("keeps a small edit in a later paragraph open when an earlier paragraph collapses", () => {
		const place = document.createElement("div");
		document.body.appendChild(place);

		const second = "Согласование занимает три дня.";
		const heavy = {
			type: "modified",
			posB: 0,
			nodeA: { textContent: BEFORE },
			nodeB: { textContent: AFTER, nodeSize: AFTER.length + 2 },
		} as unknown as DiffChange;
		const light = {
			type: "modified",
			posB: AFTER.length + 2,
			nodeA: { textContent: "Согласование занимает два дня." },
			nodeB: { textContent: second, nodeSize: second.length + 2 },
		} as unknown as DiffChange;

		const view = new EditorView(place, {
			state: EditorState.create({
				schema,
				doc: schema.node("doc", null, [
					schema.node("paragraph", null, [schema.text(AFTER)]),
					schema.node("paragraph", null, [schema.text(second)]),
				]),
				plugins: [
					collapseDeleted(
						() => [heavy, light],
						() => undefined,
					),
				],
			}),
		});

		const [first, last] = [...view.dom.querySelectorAll("p")];
		const inFirst = document.createElement("span");
		inFirst.className = "diff-inline-deleted";
		first?.prepend(inFirst);
		const inLast = document.createElement("span");
		inLast.className = "diff-inline-deleted";
		inLast.textContent = "два";
		last?.prepend(inLast);
		view.dispatch(view.state.tr);

		expect(inFirst.classList.contains("diff-inline-collapsed")).toBe(true);
		expect(inLast.classList.contains("diff-inline-collapsed")).toBe(false);
	});

	it("decides per text block inside one modified container", () => {
		const place = document.createElement("div");
		document.body.appendChild(place);

		const second = "Согласование занимает три дня.";
		const containerA = schema.node("item", null, [
			schema.node("paragraph", null, [schema.text(BEFORE)]),
			schema.node("paragraph", null, [schema.text("Согласование занимает два дня.")]),
		]);
		const containerB = schema.node("item", null, [
			schema.node("paragraph", null, [schema.text(AFTER)]),
			schema.node("paragraph", null, [schema.text(second)]),
		]);
		const change = { type: "modified", posB: 0, nodeA: containerA, nodeB: containerB } as unknown as DiffChange;

		const view = new EditorView(place, {
			state: EditorState.create({
				schema,
				doc: schema.node("doc", null, [containerB]),
				plugins: [
					collapseDeleted(
						() => [change],
						() => undefined,
					),
				],
			}),
		});

		const [first, last] = [...view.dom.querySelectorAll("p")];
		const inFirst = document.createElement("span");
		inFirst.className = "diff-inline-deleted";
		first?.prepend(inFirst);
		const inLast = document.createElement("span");
		inLast.className = "diff-inline-deleted";
		inLast.textContent = "два";
		last?.prepend(inLast);
		view.dispatch(view.state.tr);

		expect(inFirst.classList.contains("diff-inline-collapsed")).toBe(true);
		expect(inLast.classList.contains("diff-inline-collapsed")).toBe(false);
	});

	it("pairs leaves by content when a paragraph was inserted next to a small edit", () => {
		const place = document.createElement("div");
		document.body.appendChild(place);

		const inserted =
			"Отдельного экрана настройки депо не предусмотрено вовсе, все его параметры задаются в общем списке.";
		const edited = "Согласование занимает три рабочих дня.";
		const containerA = schema.node("item", null, [
			schema.node("paragraph", null, [schema.text("Согласование занимает два рабочих дня.")]),
		]);
		const containerB = schema.node("item", null, [
			schema.node("paragraph", null, [schema.text(inserted)]),
			schema.node("paragraph", null, [schema.text(edited)]),
		]);
		const change = { type: "modified", posB: 0, nodeA: containerA, nodeB: containerB } as unknown as DiffChange;

		const view = new EditorView(place, {
			state: EditorState.create({
				schema,
				doc: schema.node("doc", null, [containerB]),
				plugins: [
					collapseDeleted(
						() => [change],
						() => undefined,
					),
				],
			}),
		});

		const last = [...view.dom.querySelectorAll("p")][1];
		const inLast = document.createElement("span");
		inLast.className = "diff-inline-deleted";
		inLast.textContent = "два";
		last?.prepend(inLast);
		view.dispatch(view.state.tr);

		expect(inLast.classList.contains("diff-inline-collapsed")).toBe(false);
	});

	it("collapses a fully replaced leaf next to an untouched one", () => {
		const place = document.createElement("div");
		document.body.appendChild(place);

		const untouched = "Согласование занимает два рабочих дня.";
		const containerA = schema.node("item", null, [
			schema.node("paragraph", null, [schema.text("Старый полностью иной текст.")]),
			schema.node("paragraph", null, [schema.text(untouched)]),
		]);
		const containerB = schema.node("item", null, [
			schema.node("paragraph", null, [schema.text("Совершенно новая другая фраза.")]),
			schema.node("paragraph", null, [schema.text(untouched)]),
		]);
		const change = { type: "modified", posB: 0, nodeA: containerA, nodeB: containerB } as unknown as DiffChange;

		const view = new EditorView(place, {
			state: EditorState.create({
				schema,
				doc: schema.node("doc", null, [containerB]),
				plugins: [
					collapseDeleted(
						() => [change],
						() => undefined,
					),
				],
			}),
		});

		const first = view.dom.querySelector("p");
		const inFirst = document.createElement("span");
		inFirst.className = "diff-inline-deleted";
		inFirst.textContent = "Старый полностью иной текст.";
		first?.prepend(inFirst);
		view.dispatch(view.state.tr);

		expect(inFirst.classList.contains("diff-inline-collapsed")).toBe(true);
	});
});
