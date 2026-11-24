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
