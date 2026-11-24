import type { AvailableCatalog } from "@ext/enterprise/types/AvailableCatalog";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import mergeAvailableCatalogs from "./mergeAvailableCatalogs";

jest.mock("@ext/localization/locale/translate", () => (key: string) => key);

const link = (partial: Partial<CatalogLink>): CatalogLink => ({
	pathname: "",
	name: "x",
	logo: null,
	title: "X",
	style: null,
	group: null,
	order: 0,
	description: null,
	status: "ready",
	...partial,
});

const available = (partial: Partial<AvailableCatalog>): AvailableCatalog => ({
	name: "x",
	repo: "group/x",
	branch: "main",
	...partial,
});

describe("mergeAvailableCatalogs", () => {
	it("returns the local links unchanged when there's nothing available", () => {
		const links = [link({ name: "a", title: "A" })];

		expect(mergeAvailableCatalogs(links, [])).toBe(links);
		expect(mergeAvailableCatalogs(links, undefined)).toBe(links);
	});

	it("adds a virtual link for a catalog with no local match", () => {
		const links = [link({ name: "a", title: "A", order: 1 })];
		const result = mergeAvailableCatalogs(links, [
			available({ name: "b", repo: "group/b", branch: "develop", title: "B", style: "pink-blue" }),
		]);

		expect(result).toHaveLength(2);
		const virtual = result.find((l) => l.name === "b");
		expect(virtual).toMatchObject({
			status: "not-loaded",
			pathname: "",
			repo: "group/b",
			branch: "develop",
			title: "B",
			style: "pink-blue",
		});
	});

	it("carries logoDark through to both the virtual link and a cloning entry's patched metadata", () => {
		const virtualResult = mergeAvailableCatalogs(
			[],
			[available({ name: "b", logo: "logo.svg", logoDark: "logo-dark.svg" })],
		);
		expect(virtualResult[0].logoDark).toBe("logo-dark.svg");

		const local = link({ name: "a", title: "a", status: "cloning" });
		const patchedResult = mergeAvailableCatalogs(
			[local],
			[available({ name: "a", logo: "logo.svg", logoDark: "logo-dark.svg" })],
		);
		expect(patchedResult[0].logoDark).toBe("logo-dark.svg");
	});

	it("falls back to the repository name when the docroot has no title", () => {
		const result = mergeAvailableCatalogs([], [available({ name: "b", title: undefined })]);

		expect(result[0].title).toBe("b");
	});

	it("keeps the local catalog over the virtual one when both exist", () => {
		const local = link({ name: "a", title: "Local title" });
		const result = mergeAvailableCatalogs([local], [available({ name: "a", title: "GES title" })]);

		expect(result).toHaveLength(1);
		expect(result[0].title).toBe("Local title");
	});

	it("keeps a catalog GES lists not loaded while it is cloning, but not once it is cloned", () => {
		const result = mergeAvailableCatalogs(
			[link({ name: "a", status: "cloning" }), link({ name: "b" }), link({ name: "c", status: "cloning" })],
			[available({ name: "a" }), available({ name: "b" })],
		);

		expect(result.map((l) => [l.name, l.status])).toEqual([
			["a", "space-cloning"],
			["b", "ready"],
			["c", "cloning"],
		]);
	});

	it("patches a cloning entry's metadata from GES without clobbering it with undefined", () => {
		const local = link({ name: "a", title: "a", description: null, status: "cloning" });
		const result = mergeAvailableCatalogs(
			[local],
			[available({ name: "a", title: "Gramax Docs", description: "The docs" })],
		);

		expect(result).toHaveLength(1);
		expect(result[0].status).toBe("space-cloning");
		expect(result[0].title).toBe("Gramax Docs");
		expect(result[0].description).toBe("The docs");
	});

	it("doesn't overwrite a cloning entry's title with an absent GES title", () => {
		const local = link({ name: "a", title: "a", status: "cloning" });
		const result = mergeAvailableCatalogs([local], [available({ name: "a", title: undefined })]);

		expect(result[0].title).toBe("a");
	});

	it("appends virtual links after the local ones without sorting", () => {
		const links = [link({ name: "b", title: "Bravo", order: 0 })];
		const result = mergeAvailableCatalogs(links, [
			available({ name: "c", title: "Charlie", order: 0 }),
			available({ name: "a", title: "Alpha", order: 0 }),
		]);

		expect(result.map((l) => l.name)).toEqual(["b", "c", "a"]);
	});

	it("titles a metadata-less catalog with its repository name", () => {
		const result = mergeAvailableCatalogs([], [available({ name: "test-main", repo: "stanislav/test-main" })]);

		expect(result[0].title).toBe("test-main");
		expect(result[0].status).toBe("not-loaded");
		expect(result[0].logo).toBeNull();
		expect(result[0].description).toBeNull();
	});
});
