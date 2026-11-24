/** @jest-environment node */
import { type WorkspaceConfig, type WorkspaceLayoutItem, WorkspaceView } from "@ext/workspace/WorkspaceConfig";
import { UNCATEGORIZED_ID } from "./homeLayoutTypes";
import { mergeLayoutItems, mergeWorkspaceLayoutItems } from "./mergeSections";

const section = (id: string, items: WorkspaceLayoutItem[]): WorkspaceLayoutItem => ({
	type: "section",
	id,
	title: id,
	view: WorkspaceView.section,
	items,
});

describe("mergeLayoutItems", () => {
	test("keeps a hidden catalog at its previous sibling position", () => {
		const previous = section("docs", [
			{ type: "catalog", name: "a" },
			{ type: "catalog", name: "hidden" },
			{ type: "catalog", name: "b" },
		]);
		const next = section("docs", [
			{ type: "catalog", name: "b" },
			{ type: "catalog", name: "a" },
		]);

		expect(mergeLayoutItems([previous], [next], ["a", "b"])[0]).toMatchObject({
			items: [
				{ type: "catalog", name: "b" },
				{ type: "catalog", name: "a" },
				{ type: "catalog", name: "hidden" },
			],
		});
	});

	test("saves only the new place of a catalog that the layout listed twice", () => {
		const previous = [
			section("a", [{ type: "catalog", name: "dup" }]),
			section("b", [{ type: "catalog", name: "dup" }]),
		];
		const next = [section("a", []), section("b", [{ type: "catalog", name: "dup" }])];

		expect(mergeLayoutItems(previous, next, ["dup"])).toEqual(next);
	});

	test("does not restore a visible catalog moved to the root", () => {
		const previous = section("docs", [{ type: "catalog", name: "moved" }]);
		const next = [section("docs", []), { type: "catalog" as const, name: "moved" }];
		expect(mergeLayoutItems([previous], next, ["moved"])).toEqual(next);
	});

	test("keeps a fully hidden section", () => {
		const hidden = section("secret", [{ type: "catalog", name: "private" }]);
		expect(mergeLayoutItems([hidden], [], [])).toEqual([hidden]);
	});

	test("keeps an item of a kind this client cannot show at its previous sibling position", () => {
		const image = { type: "widget", widget: "image", id: "img", w: 1, h: 1, props: {} } as never;
		const previous = section("docs", [{ type: "catalog", name: "a" }, image, { type: "catalog", name: "b" }]);
		const next = section("docs", [
			{ type: "catalog", name: "b" },
			{ type: "catalog", name: "a" },
		]);

		expect(mergeLayoutItems([previous], [next], ["a", "b"])[0]).toMatchObject({
			items: [{ type: "catalog", name: "b" }, { type: "catalog", name: "a" }, image],
		});
	});

	test("keeps an unknown root item", () => {
		const carousel = { type: "carousel", id: "c" } as never;
		expect(mergeLayoutItems([carousel], [], [])).toEqual([carousel]);
	});

	test("drops a widget the user removed", () => {
		const widget: WorkspaceLayoutItem = {
			type: "widget",
			widget: "html",
			id: "w",
			w: 1,
			h: 1,
			props: { html: "<p>x</p>" },
		};
		expect(mergeLayoutItems([section("docs", [widget])], [section("docs", [])], [])).toEqual([section("docs", [])]);
	});
});

describe("mergeWorkspaceLayoutItems", () => {
	const visibleSections = [{ id: UNCATEGORIZED_ID, items: [{ type: "catalog" as const, name: "visible" }] }];
	const config = (personal?: WorkspaceLayoutItem[]): WorkspaceConfig => ({
		name: "Workspace",
		layout: {
			items: [
				{ type: "catalog", name: "visible" },
				{ type: "catalog", name: "shared-hidden" },
			],
			...(personal ? { personal: { items: personal } } : {}),
		},
	});

	test("merges a shared save into the shared layout", () => {
		expect(mergeWorkspaceLayoutItems(config([]), visibleSections, "global")).toEqual([
			{ type: "catalog", name: "visible" },
			{ type: "catalog", name: "shared-hidden" },
		]);
	});

	test("merges a personal save into the personal layout", () => {
		const personal: WorkspaceLayoutItem[] = [
			{ type: "catalog", name: "visible" },
			{ type: "catalog", name: "personal-hidden" },
		];

		expect(mergeWorkspaceLayoutItems(config(personal), visibleSections, "personal")).toEqual(personal);
	});

	test("starts a first personal save from the shared layout", () => {
		expect(mergeWorkspaceLayoutItems(config(), visibleSections, "personal")).toEqual([
			{ type: "catalog", name: "visible" },
			{ type: "catalog", name: "shared-hidden" },
		]);
	});
});

describe("a reference to a shared widget the new list lacks", () => {
	test("is dropped, wherever it stood", () => {
		const previous = [
			{ type: "shared-widget" as const, id: "top" },
			section("docs", [
				{ type: "shared-widget", id: "inner" },
				{ type: "catalog", name: "a" },
			]),
		];
		const next = [section("docs", [{ type: "catalog", name: "a" }])];

		expect(mergeLayoutItems(previous, next, ["a"])).toEqual(next);
	});

	test("is kept when the new list still has it", () => {
		const reference = { type: "shared-widget" as const, id: "w" };

		expect(mergeLayoutItems([reference], [reference], [])).toEqual([reference]);
	});
});

test("preserves a future widget inside a section at its previous position", () => {
	const future = { type: "widget", widget: "image", id: "future", w: 2, h: 2, props: { src: "image.png" } } as never;
	const previous = [section("docs", [{ type: "catalog", name: "a" }, future, { type: "catalog", name: "b" }])];
	const next = [
		section("docs", [
			{ type: "catalog", name: "b" },
			{ type: "catalog", name: "a" },
		]),
	];
	const merged = mergeLayoutItems(previous, next, ["a", "b"]);
	expect(merged).toEqual([section("docs", [{ type: "catalog", name: "b" }, { type: "catalog", name: "a" }, future])]);
});

test("moving a known shared reference does not restore its old position beside a hidden future reference", () => {
	const known = {
		type: "widget",
		widget: "html",
		id: "known",
		w: 1,
		h: 1,
		props: { html: "<p>x</p>" },
	} as WorkspaceLayoutItem;
	const future = {
		type: "widget",
		widget: "image",
		id: "future",
		w: 2,
		h: 2,
		props: {},
	} as unknown as WorkspaceLayoutItem;
	const ref = (id: string): WorkspaceLayoutItem => ({ type: "shared-widget", id });
	const config: WorkspaceConfig = {
		name: "Workspace",
		layout: {
			items: [known, future],
			personal: { items: [section("old", [ref("known"), ref("future")])] },
		},
	};
	const next = [{ id: UNCATEGORIZED_ID, items: [{ ...known, shared: true }] }] as never;
	expect(mergeWorkspaceLayoutItems(config, next, "personal")).toEqual([
		section("old", [ref("future")]),
		ref("known"),
	]);
});

test("removing a known shared reference preserves only the unknown existing reference", () => {
	const known = {
		type: "widget",
		widget: "html",
		id: "known",
		w: 1,
		h: 1,
		props: { html: "<p>x</p>" },
	} as WorkspaceLayoutItem;
	const future = {
		type: "widget",
		widget: "image",
		id: "future",
		w: 2,
		h: 2,
		props: {},
	} as unknown as WorkspaceLayoutItem;
	const ref = (id: string): WorkspaceLayoutItem => ({ type: "shared-widget", id });
	const config: WorkspaceConfig = {
		name: "Workspace",
		layout: {
			items: [known, future],
			personal: { items: [ref("known"), ref("future"), ref("gone")] },
		},
	};
	expect(mergeWorkspaceLayoutItems(config, [{ id: UNCATEGORIZED_ID, items: [] }], "personal")).toEqual([
		ref("future"),
	]);
});
