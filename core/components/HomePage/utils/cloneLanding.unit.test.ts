/**
 * @jest-environment node
 */

import homeSections from "@core/utils/homeSections";
import cloneLanding from "./cloneLanding";
import homeFolderBack from "./homeFolderBack";
import { catalogItem } from "./homeLayoutBuilders";
import { type HomeFolder, type HomeSections, UNCATEGORIZED_ID } from "./homeLayoutTypes";

const folder = (id: string, items: string[], href?: string): HomeFolder => ({
	type: "folder",
	id,
	title: id,
	items,
	...(href ? { href } : {}),
});

const layout = (): HomeSections => [
	{ id: "docs", items: [catalogItem("a"), folder("guides", ["g", "both"], "/home/docs/guides")] },
	{ id: UNCATEGORIZED_ID, items: [catalogItem("both"), folder("misc", ["m"], "/home/misc")] },
];

describe("cloneLanding", () => {
	test("a catalog shown right in a section stays on the home page", () => {
		expect(cloneLanding(layout(), "a", [])).toEqual({ href: "/", selector: '[data-catalog-card="a"]' });
	});

	test("a catalog both in a folder and right in a section stays on the home page", () => {
		expect(cloneLanding(layout(), "both", []).href).toBe("/");
	});

	test("a catalog only in a folder but among the favorites stays on the home page", () => {
		expect(cloneLanding(layout(), "g", ["g"]).href).toBe("/");
	});

	test("a catalog only in a folder opens that folder and reveals its card there", () => {
		expect(cloneLanding(layout(), "g", [])).toEqual({
			href: "/home/docs/guides",
			selector: '[data-catalog-card="g"]',
		});
		expect(cloneLanding(layout(), "m", []).href).toBe("/home/misc");
	});

	test("a folder without its own page, or a catalog the layout does not know, falls back to the home page", () => {
		const sections: HomeSections = [{ id: "docs", items: [folder("draft", ["d"])] }];

		expect(cloneLanding(sections, "d", []).href).toBe("/");
		expect(cloneLanding(sections, "unknown", []).href).toBe("/");
		expect(cloneLanding([], "unknown", []).href).toBe("/");
	});

	test.each([
		["g", "docs", "guides"],
		["m", UNCATEGORIZED_ID, "misc"],
	])("going back from the folder %s was opened in returns home to that folder", (name, containerId, folderId) => {
		const path = homeSections.getHomePathSections(cloneLanding(layout(), name, []).href);
		const folderTarget = { containerId: path.length === 1 ? UNCATEGORIZED_ID : path[0] };

		expect(path[path.length - 1]).toBe(folderId);
		expect(homeFolderBack(folderTarget, "/", folderId)).toEqual({
			href: "/",
			selector: `[data-group-key="${containerId}"] [data-folder="${folderId}"]`,
		});
	});
});
