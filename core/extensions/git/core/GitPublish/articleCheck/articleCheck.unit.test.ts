import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { resolveErrorCheckLevels } from "@ext/healthcheck/logic/errorCheckLevels";
import type { CatalogErrors } from "@ext/healthcheck/logic/Healthcheck";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { getCheckedFilePaths, groupProblemsByFile, summarizeArticleCheck } from "./articleCheck";

const entry = (type: string, path: string, status = FileStatus.modified) =>
	({ type, filepath: { new: path, old: path }, overview: { status } }) as unknown as DiffFlattenTreeAnyItem;

const levels = resolveErrorCheckLevels({ title: "error", markup: "error" });

const error = (filePath: string | undefined, value = "v") => ({
	code: "InvalidRef",
	message: "",
	args: { value, title: "", logicPath: "", editorLink: "", filePath },
});

test("checks every changed article except a deleted one, and no resources", () => {
	const entries = [
		entry("item", "a.md"),
		entry("item", "gone.md", FileStatus.delete),
		entry("resource", "a.png"),
		entry("node", "folder"),
		entry("item", "new.md", FileStatus.new),
	];
	expect(getCheckedFilePaths(entries)).toEqual(["a.md", "new.md"]);
});

test("problems are grouped by the requested file path with the level the workspace gives their rule", () => {
	const problems = groupProblemsByFile(
		{
			title: [error("a.md", "Add a title")],
			links: [error("a.md", "x.md"), error("b.md", "y.md"), error(undefined)],
		} as Partial<CatalogErrors>,
		levels,
	);
	expect(problems.get("a.md")).toEqual([
		{ group: "title", level: "error", value: "Add a title", hint: undefined },
		{ group: "links", level: "warning", value: "x.md", hint: undefined },
	]);
	expect(problems.get("b.md")).toEqual([{ group: "links", level: "warning", value: "y.md", hint: undefined }]);
	expect(problems.size).toBe(2);
});

test("only selected articles with an error block publishing", () => {
	const problems = groupProblemsByFile(
		{
			title: [error("a.md"), error("b.md")],
			markup: [error("a.md")],
			links: [error("c.md")],
		} as Partial<CatalogErrors>,
		levels,
	);
	expect(summarizeArticleCheck(problems, (path) => path !== "b.md")).toEqual({
		errors: 3,
		errorArticles: 2,
		warnings: 1,
		blockingArticles: 1,
	});
});

test("an ignored rule shows nothing, and without a configured level every rule is a warning", () => {
	const errors = { title: [error("a.md")], links: [error("b.md")] } as Partial<CatalogErrors>;
	const ignored = groupProblemsByFile(errors, resolveErrorCheckLevels({ title: "ignore" }));
	expect([...ignored.keys()]).toEqual(["b.md"]);
	const unset = groupProblemsByFile(errors, resolveErrorCheckLevels(undefined));
	expect([...unset.values()].flat().map(({ level }) => level)).toEqual(["warning", "warning"]);
});
