/** @jest-environment node */
import homeSections from "@core/utils/homeSections";
import {
	isSectionItem,
	type SectionLayoutItem,
	type WidgetLayoutItem,
	type WorkspaceLayoutItem,
	WorkspaceView,
} from "@ext/workspace/WorkspaceConfig";
import { buildState } from "./homeLayoutBuilders";
import { UNCATEGORIZED_ID } from "./homeLayoutTypes";
import { mergeWorkspaceLayoutItems } from "./mergeSections";
import { markSharedWidgets, resolvePersonalLayout } from "./sharedWidgets";

const widget = (id: string, text = id): WidgetLayoutItem => ({
	type: "widget",
	id,
	widget: "content",
	w: 1,
	h: 2,
	props: { document: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] } },
});

const ref = (id: string): WorkspaceLayoutItem => ({ type: "shared-widget", id });

const catalog = (name: string): WorkspaceLayoutItem => ({ type: "catalog", name });

const section = (id: string, items: WorkspaceLayoutItem[], view = WorkspaceView.section): SectionLayoutItem => ({
	type: "section",
	id,
	title: id,
	view,
	items,
});

const ids = (items: WorkspaceLayoutItem[]): string[] =>
	items.map((item) => (item.type === "catalog" ? item.name : item.id));

const flat = (items: WorkspaceLayoutItem[]): WorkspaceLayoutItem[] =>
	items.flatMap((item) => (isSectionItem(item) ? [item, ...flat(item.items)] : [item]));

const sectionIn = (items: WorkspaceLayoutItem[], id: string) =>
	items.find((item): item is SectionLayoutItem => isSectionItem(item) && item.id === id);

describe("resolvePersonalLayout", () => {
	const shared = [section("docs", [catalog("a"), widget("w1"), catalog("b")]), widget("w2")];

	test("without a personal view every widget of the shared view is marked shared", () => {
		const resolved = resolvePersonalLayout(shared, undefined);

		expect(sectionIn(resolved, "docs")?.items[1]).toMatchObject({ id: "w1", shared: true });
		expect(resolved[1]).toMatchObject({ id: "w2", shared: true });
	});

	test("a reference becomes the widget of the shared view, marked shared", () => {
		const personal = [section("mine", [ref("w1"), catalog("a")])];

		const resolved = resolvePersonalLayout([widget("w1", "new text")], personal);

		expect(sectionIn(resolved, "mine")?.items[0]).toEqual({ ...widget("w1", "new text"), shared: true });
	});

	test("a reference to a widget the administrator deleted disappears", () => {
		const resolved = resolvePersonalLayout([], [section("mine", [ref("gone"), catalog("a")])]);

		expect(ids(sectionIn(resolved, "mine")?.items ?? [])).toEqual(["a"]);
	});

	test("a widget no reference mentions stands after its neighbour in its own section", () => {
		const personal = [section("docs", [catalog("b"), catalog("a")])];

		const resolved = resolvePersonalLayout(shared, personal);

		expect(ids(sectionIn(resolved, "docs")?.items ?? [])).toEqual(["b", "a", "w1"]);
	});

	test("a widget whose neighbour is in its section stands right after the neighbour", () => {
		const personal = [section("docs", [catalog("a"), catalog("b"), catalog("c")])];

		const resolved = resolvePersonalLayout(shared, personal);

		expect(ids(sectionIn(resolved, "docs")?.items ?? [])).toEqual(["a", "w1", "b", "c"]);
	});

	test("a widget stands uncategorized when its section is gone", () => {
		const resolved = resolvePersonalLayout(shared, [catalog("x")]);

		expect(ids(resolved)).toEqual(["x", "w1", "w2"]);
	});

	test("a widget stands uncategorized when its section became a folder", () => {
		const personal = [section("docs", [catalog("a")], WorkspaceView.folder)];

		const resolved = resolvePersonalLayout(shared, personal);

		expect(ids(resolved)).toEqual(["docs", "w2", "w1"]);
		expect(ids(sectionIn(resolved, "docs")?.items ?? [])).toEqual(["a"]);
	});

	test("a top-level widget stands after its top-level neighbour", () => {
		const resolved = resolvePersonalLayout(
			[catalog("x"), widget("w3"), catalog("y")],
			[catalog("y"), catalog("x")],
		);

		expect(ids(resolved)).toEqual(["y", "x", "w3"]);
	});

	test("a catalog is left as the personal view has it", () => {
		const resolved = resolvePersonalLayout([catalog("a")], [catalog("b")]);

		expect(ids(resolved)).toEqual(["b"]);
	});

	test("the personal view's own widget stays unmarked", () => {
		const resolved = resolvePersonalLayout([], [widget("mine")]);

		expect(resolved[0]).not.toHaveProperty("shared");
	});
});

const roundTrip = (global: WorkspaceLayoutItem[], personal: WorkspaceLayoutItem[] | undefined) => {
	const resolved = resolvePersonalLayout(global, personal);
	const names = [
		...new Set(
			JSON.stringify(resolved)
				.match(/"name":"([^"]+)"/g)
				?.map((m) => m.slice(8, -1)),
		),
	];
	const links = names.map((name) => ({ name }));
	const sections = buildState(homeSections.buildHomeLayout(links as never, resolved)).sections;
	return mergeWorkspaceLayoutItems(
		{ name: "Workspace", layout: { items: global, ...(personal ? { personal: { items: personal } } : {}) } },
		sections,
		"personal",
	);
};

describe("a personal view saved again", () => {
	const global = [section("docs", [catalog("a"), widget("w1")]), widget("w2")];

	test("holds references to shared widgets and no copies", () => {
		const personal = [section("docs", [ref("w1"), catalog("a")]), ref("w2"), widget("mine")];

		const saved = roundTrip(global, personal);

		expect(JSON.stringify(saved)).not.toContain(JSON.stringify(widget("w1")));
		expect(sectionIn(saved, "docs")?.items.map((item) => item.type)).toEqual(["shared-widget", "catalog"]);
		expect(saved.map((item) => item.type)).toEqual(["section", "shared-widget", "widget"]);
	});

	test("the first save, when the shared view is the previous list, writes references and no copies", () => {
		const saved = roundTrip(global, undefined);

		expect(JSON.stringify(saved)).not.toContain('"type":"widget"');
		expect(sectionIn(saved, UNCATEGORIZED_ID)).toBeUndefined();
		expect(flat(saved).filter((item) => item.type === "shared-widget")).toHaveLength(2);
	});

	test("a shared widget the user did not see anywhere is not kept as a hidden copy", () => {
		const saved = roundTrip(global, [ref("w1"), ref("gone")]);

		expect(
			saved.filter((item) => item.type === "shared-widget").map((item) => (item as { id: string }).id),
		).toEqual(["w1", "w2"]);
	});
});

describe("markSharedWidgets", () => {
	test("marks the widgets of every section and leaves catalogs alone", () => {
		const marked = markSharedWidgets([{ id: "s", items: [widget("w1"), { type: "catalog", name: "a" }] }]);

		expect(marked[0].items[0]).toMatchObject({ id: "w1", shared: true });
		expect(marked[0].items[1]).toEqual({ type: "catalog", name: "a" });
	});
});

const futureWidget = {
	type: "widget",
	widget: "image",
	id: "future",
	w: 2,
	h: 2,
	props: { src: "image.png" },
} as unknown as WorkspaceLayoutItem;

test("preserves a personal reference to a shared widget this client cannot display", () => {
	expect(roundTrip([futureWidget], [ref("future"), ref("gone")])).toEqual([ref("future")]);
});

test("preserves hidden shared references and their containers inside personal folders", () => {
	const personal = [section("docs", [section("folder", [ref("future"), ref("gone")])])];
	expect(roundTrip([section("shared", [futureWidget])], personal)).toEqual([
		section("docs", [section("folder", [ref("future")])]),
	]);
});
