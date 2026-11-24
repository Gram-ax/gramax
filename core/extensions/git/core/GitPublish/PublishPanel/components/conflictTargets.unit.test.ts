import conflictTargets from "@ext/git/core/GitPublish/PublishPanel/components/conflictTargets";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

const entry = (path: string, status: FileStatus, type: "item" | "resource" = "item") =>
	({
		filepath: { new: path, old: path },
		overview: { added: 0, isLfs: false, removed: 0, size: 0, status },
		pathname: type === "item" ? `/catalog/${path}` : undefined,
		type,
	}) as never;

describe("conflictTargets", () => {
	test("gives an article one stop per unresolved block", () => {
		const targets = conflictTargets([{ count: 2, path: "article.md" }], [entry("article.md", FileStatus.conflict)]);

		expect(targets).toEqual([
			{ ordinal: 0, path: "article.md", pathname: "/catalog/article.md" },
			{ ordinal: 1, path: "article.md", pathname: "/catalog/article.md" },
		]);
	});

	// A file reaches the panel as a resource and has no address to push, which is why the arrows
	// used to walk past it.
	test("gives a conflicted file a stop of its own", () => {
		const file = entry(".gitignore", FileStatus.conflict, "resource");

		const targets = conflictTargets([], [file]);

		expect(targets).toEqual([{ entry: file, ordinal: 0, path: ".gitignore" }]);
	});

	// The health check answers a moment after the panel opens. Until it does, an article is still an
	// article: sending it to the file chooser offers two versions of something that has none.
	test("keeps an article an article before the health check has counted it", () => {
		const targets = conflictTargets([], [entry("overview.md", FileStatus.conflict)]);

		expect(targets).toEqual([{ ordinal: 0, path: "overview.md", pathname: "/catalog/overview.md" }]);
	});

	test("keeps the order the panel lists them in", () => {
		const targets = conflictTargets(
			[{ count: 1, path: "article.md" }],
			[
				entry("first.png", FileStatus.conflict, "resource"),
				entry("article.md", FileStatus.conflict),
				entry("untouched.md", FileStatus.modified),
			],
		);

		expect(targets.map((target) => target.path)).toEqual(["first.png", "article.md"]);
	});
});
