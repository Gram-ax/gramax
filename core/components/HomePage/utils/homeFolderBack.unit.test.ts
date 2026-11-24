/**
 * @jest-environment node
 */

import homeFolderBack from "./homeFolderBack";
import { UNCATEGORIZED_ID } from "./homeLayoutTypes";

describe("homeFolderBack", () => {
	test("a folder of a section returns home and reveals the card inside that section", () => {
		expect(homeFolderBack({ containerId: "docs" }, "/home/docs", "guides")).toEqual({
			href: "/",
			selector: '[data-group-key="docs"] [data-folder="guides"]',
		});
	});

	test("an uncategorized folder returns home and reveals the card inside the uncategorized group", () => {
		expect(homeFolderBack({ containerId: UNCATEGORIZED_ID }, "/", "misc")).toEqual({
			href: "/",
			selector: `[data-group-key="${UNCATEGORIZED_ID}"] [data-folder="misc"]`,
		});
	});

	test("a folder the layout store does not know returns to its parent page and reveals the card there", () => {
		expect(homeFolderBack(null, "/home/docs", "guides")).toEqual({
			href: "/home/docs",
			selector: '[data-folder="guides"]',
		});
	});
});
