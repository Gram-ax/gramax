import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import sortCatalogLinks from "./sortCatalogLinks";

const link = (name: string, title: string, order: number): CatalogLink =>
	({ name, title, order, pathname: "", logo: null, style: null, group: null, description: null }) as CatalogLink;

describe("sortCatalogLinks", () => {
	it("orders by `order`, then by title", () => {
		const links = [link("c", "Charlie", 0), link("z", "Zulu", -1), link("a", "Alpha", 0), link("b", "Bravo", 1)];

		expect(sortCatalogLinks(links).map((l) => l.name)).toEqual(["z", "a", "c", "b"]);
	});

	it("leaves the input array untouched", () => {
		const links = [link("b", "Bravo", 0), link("a", "Alpha", 0)];

		sortCatalogLinks(links);

		expect(links.map((l) => l.name)).toEqual(["b", "a"]);
	});
});
