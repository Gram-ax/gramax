import Path from "@core/FileProvider/Path/Path";
import {
	catalogSummaryAttributes,
	countClassification,
	createCatalogEventsSummary,
	groupingAttributes,
} from "@ext/Watchers/fsEventsSummary";

describe("fsEventsSummary", () => {
	test("counts every outcome and samples the events outside the catalog", () => {
		const summary = createCatalogEventsSummary("gramax-board");

		countClassification(summary, "", { type: "rescan" });
		countClassification(summary, "gramax-board/a", { type: "structural" });
		countClassification(summary, "gramax-board/b.md", {
			type: "patch",
			catalogRel: new Path("b.md"),
			articleRelPath: "gramax-board/b.md",
		});
		countClassification(summary, "gramax-board/c.md", { type: "ignore", reason: "self-write" });
		countClassification(summary, "gramax-board/d.png", { type: "ignore", reason: "not-an-article" });
		for (let i = 0; i < 7; i++)
			countClassification(summary, `board/task-${i}.md`, { type: "ignore", reason: "outside-catalog" });

		expect(catalogSummaryAttributes(summary)).toEqual({
			basePath: "gramax-board",
			skipped: "",
			rescan: 1,
			structural: 1,
			patch: 1,
			"ignored.outsideCatalog": 7,
			"ignored.selfWrite": 1,
			"ignored.notAnArticle": 1,
			outsideCatalogSamples: [
				"board/task-0.md",
				"board/task-1.md",
				"board/task-2.md",
				"board/task-3.md",
				"board/task-4.md",
			],
			navChanged: false,
			changedArticles: 0,
			updated: false,
		});
	});

	test("reports the repository state a skipped catalog was in", () => {
		const summary = createCatalogEventsSummary("notes");
		summary.skipped = "checkout";

		expect(catalogSummaryAttributes(summary)).toMatchObject({ skipped: "checkout", rescan: 0, structural: 0 });
	});

	test("grouping reports duplicates and samples the events no catalog owns", () => {
		const unowned = ["a/1.md", "a/2.md", "a/3.md", "a/4.md", "a/5.md", "a/6.md"];

		expect(groupingAttributes({ received: 10, unique: 8, catalogs: 2, gitInternal: 1, unowned })).toEqual({
			received: 10,
			deduped: 2,
			catalogs: 2,
			gitInternal: 1,
			unowned: 6,
			unownedSamples: unowned.slice(0, 5),
		});
	});
});
