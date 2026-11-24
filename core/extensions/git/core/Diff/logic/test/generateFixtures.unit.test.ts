import generateDiffFixtures from "@ext/git/core/Diff/logic/test/utils/generateDiffFixtures";

// Rewrites `trees.json`, so it runs only on demand:
//   GENERATE_DIFF_FIXTURES=true bun run test:unit --testPathPattern generateFixtures
const shouldRun = process.env.GENERATE_DIFF_FIXTURES === "true";

(shouldRun ? describe : describe.skip)("diff fixtures generation", () => {
	it("writes trees.json for every fixture with markdown", async () => {
		const { written, failed } = await generateDiffFixtures();

		expect(failed).toEqual([]);
		expect(written.length).toBeGreaterThan(0);
	});
});
