import { isCollected } from "@core/Event/test/collectGarbage";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";

// The workspace reload makes the repository of the new catalog inside a closure that holds the previous one.
const brokenWhileHolding = () => {
	const previousCatalog = { name: "previous catalog" };
	const connect = () =>
		(Object.create(BrokenRepository.prototype) as BrokenRepository).withError(
			new Error("could not find repository", { cause: new Error("libgit2: not found") }),
		);
	const repo = connect();
	void (() => previousCatalog);
	return { repo, previousCatalog: new WeakRef(previousCatalog) };
};

describe("BrokenRepository", () => {
	test("keeps its error without what was running when the error was made", async () => {
		const { repo, previousCatalog } = brokenWhileHolding();

		expect(await isCollected(previousCatalog)).toBe(true);
		expect(repo.error.message).toBe("could not find repository");
		expect(repo.error.stack).toContain("connect");
	});
});
